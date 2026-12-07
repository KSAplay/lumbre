import mongoose from "mongoose";
import { tablesMock } from "../data/mock.js";
import { Order } from "../models/Order.js";
import { Shift } from "../models/Shift.js";
import { TablePayment } from "../models/TablePayment.js";
import { formatTableLabel } from "../utils/formatTableLabel.js";

/** Plato de la carta ya insertado en BBDD. */
export type DishRef = { _id: string; name: string; price: number };

export type SeedHistoryOptions = {
  /** Instante de referencia del seed; "hoy" es el día de este instante. */
  now: number;
  dishByCode: Map<number, DishRef>;
  /** Primer número de comanda libre. */
  firstNumber: number;
  /** Primer día a generar, en días anteriores a hoy (1 = ayer). */
  firstDaysAgo: number;
  /** Último día a generar, en días anteriores a hoy. */
  lastDaysAgo: number;
  receptionId?: string;
  receptionName: string;
};

/** Días de historial que generan los seeds, contados hacia atrás desde hoy. */
export const HISTORY_DAYS_BACK = 30;

/** Semilla fija para que cada ejecución del seed produzca el mismo historial. */
const HISTORY_SEED = 20261207;

/** Mesas cobradas de un día medio por día de la semana (domingo = 0). */
const BASE_TABLES_BY_WEEKDAY = [17, 11, 11, 12, 14, 22, 26] as const;

/** Reparto de comensales por mesa: `[comensales, peso]`. */
const GUEST_OPTIONS: [number, number][] = [
  [1, 6],
  [2, 38],
  [3, 14],
  [4, 28],
  [5, 6],
  [6, 6],
  [7, 1],
  [8, 1],
];

const STARTERS: [number, number][] = [
  [1, 28],
  [2, 18],
  [3, 20],
  [4, 16],
];
const MAINS: [number, number][] = [
  [5, 32],
  [6, 22],
  [7, 20],
  [8, 18],
];
const DESSERTS: [number, number][] = [
  [9, 55],
  [10, 45],
];

/**
 * Generador pseudoaleatorio determinista (mulberry32).
 *
 * @param seed - Semilla entera.
 * @returns Función que devuelve números en [0, 1).
 */
function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Elige un elemento según sus pesos relativos.
 *
 * @param options - Pares `[valor, peso]`.
 */
function pickWeighted<T>(options: readonly [T, number][], random: () => number): T {
  const total = options.reduce((sum, [, weight]) => sum + weight, 0);
  let cursor = random() * total;
  for (const [value, weight] of options) {
    cursor -= weight;
    if (cursor < 0) return value;
  }
  const last = options[options.length - 1];
  if (!last) throw new Error("pickWeighted requiere al menos una opción");
  return last[0];
}

/** Entero aleatorio en el rango inclusivo [min, max]. */
function randomInt(min: number, max: number, random: () => number): number {
  return min + Math.floor(random() * (max - min + 1));
}

/**
 * Crea las líneas de consumo de una mesa: principales por comensal, entradas
 * y postres para compartir y bebidas.
 *
 * @returns Cantidad pedida por código de plato.
 */
function buildTableOrder(
  guests: number,
  random: () => number,
): Map<number, number> {
  const lines = new Map<number, number>();
  const add = (code: number, quantity = 1) => {
    if (quantity > 0) lines.set(code, (lines.get(code) ?? 0) + quantity);
  };

  for (let i = 0; i < guests; i += 1) add(pickWeighted(MAINS, random));

  const starters = Math.round(guests * (0.35 + random() * 0.4));
  for (let i = 0; i < starters; i += 1) add(pickWeighted(STARTERS, random));

  const desserts = Math.round(guests * (0.15 + random() * 0.35));
  for (let i = 0; i < desserts; i += 1) add(pickWeighted(DESSERTS, random));

  const pisco = Math.round(guests * (0.25 + random() * 0.4));
  add(12, pisco);
  add(11, Math.max(1, Math.round((guests - pisco) / 2)));

  return lines;
}

/** Fecha local a las `hours:minutes` del día situado `daysAgo` días antes de `now`. */
function dayAt(now: number, daysAgo: number, hours: number, minutes = 0): Date {
  const date = new Date(now);
  date.setHours(hours, minutes, 0, 0);
  date.setDate(date.getDate() - daysAgo);
  return date;
}

/**
 * Hora de cobro con dos picos: comida y cena.
 *
 * @returns Fecha dentro del servicio (13:00–23:30) del día indicado.
 */
function paidAtFor(now: number, daysAgo: number, random: () => number): Date {
  const lunch = random() < 0.52;
  const minutesFrom = lunch ? 14 * 60 : 21 * 60;
  const span = lunch ? 120 : 130;
  const minute = minutesFrom + Math.floor(random() * span);
  return dayAt(now, daysAgo, Math.floor(minute / 60), minute % 60);
}

/**
 * Inserta cobros históricos de días anteriores a hoy: por cada día crea las
 * rondas pagadas, los cobros de mesa y el cierre de turno correspondiente.
 *
 * El volumen depende del día de la semana (viernes y sábado fuertes), con una
 * tendencia suave al alza y algún día flojo. Los datos son deterministas.
 *
 * @returns El siguiente número de comanda libre.
 * @throws Error si falta algún plato de la carta que usa el generador.
 */
export async function seedHistory(options: SeedHistoryOptions): Promise<number> {
  const {
    now,
    dishByCode,
    firstDaysAgo,
    lastDaysAgo,
    receptionId,
    receptionName,
  } = options;
  const random = createRandom(HISTORY_SEED);
  const tables = tablesMock.map((t) => ({
    id: t.id,
    number: t.number,
    capacity: t.capacity,
  }));
  const totalDays = lastDaysAgo - firstDaysAgo + 1;
  let number = options.firstNumber;

  for (let daysAgo = lastDaysAgo; daysAgo >= firstDaysAgo; daysAgo -= 1) {
    const opening = dayAt(now, daysAgo, 13, 0);
    const closing = dayAt(now, daysAgo, 23, 30);
    const weekday = opening.getDay();

    const progress = (lastDaysAgo - daysAgo) / Math.max(1, totalDays - 1);
    const trend = 0.88 + 0.14 * progress;
    const noise = 0.82 + random() * 0.36;
    const slowDay = random() < 0.08 ? 0.7 : 1;
    const tablesPaid = Math.max(
      5,
      Math.round(
        (BASE_TABLES_BY_WEEKDAY[weekday] ?? 12) * trend * noise * slowDay,
      ),
    );

    const orders: Record<string, unknown>[] = [];
    const payments: Record<string, unknown>[] = [];
    const products = new Map<
      number,
      { dishCode: number; name: string; quantity: number; revenue: number }
    >();
    let revenue = 0;
    let guestsServed = 0;

    for (let i = 0; i < tablesPaid; i += 1) {
      const table = tables[randomInt(0, tables.length - 1, random)];
      if (!table) throw new Error("El mock no define mesas para el historial");
      const drawn = pickWeighted(GUEST_OPTIONS, random);
      const guests = Math.max(1, Math.min(drawn, table.capacity));
      const paidAt = paidAtFor(now, daysAgo, random);

      const items = [...buildTableOrder(guests, random)].map(
        ([dishCode, quantity]) => {
          const dish = dishByCode.get(dishCode);
          if (!dish) {
            throw new Error(`Plato ${dishCode} no encontrado en el historial`);
          }
          const line = products.get(dishCode) ?? {
            dishCode,
            name: dish.name,
            quantity: 0,
            revenue: 0,
          };
          line.quantity += quantity;
          line.revenue = round2(line.revenue + dish.price * quantity);
          products.set(dishCode, line);
          return {
            menuItem: dish._id,
            dishCode,
            name: dish.name,
            price: dish.price,
            quantity,
            done: true,
          };
        },
      );

      const total = round2(
        items.reduce((sum, item) => sum + item.price * item.quantity, 0),
      );
      revenue += total;
      guestsServed += guests;

      const orderId = new mongoose.Types.ObjectId();
      orders.push({
        _id: orderId,
        number,
        tableId: table.id,
        tableLabel: formatTableLabel(table.number),
        tableNumber: table.number,
        status: "pagado",
        sentAt: new Date(paidAt.getTime() - 45 * 60_000),
        completedAt: new Date(paidAt.getTime() - 8 * 60_000),
        paidAt,
        items,
      });
      number += 1;

      payments.push({
        tableId: table.id,
        tableNumber: table.number,
        guestCount: guests,
        total,
        orders: [orderId],
        paidAt,
      });
    }

    await Order.insertMany(orders);
    await TablePayment.insertMany(payments);

    const totalRevenue = round2(revenue);
    await Shift.create({
      startedAt: opening,
      endedAt: closing,
      ...(receptionId ? { closedBy: receptionId } : {}),
      closedByName: receptionName,
      totalRevenue,
      tablesPaid,
      guestsServed,
      averageTicket: round2(totalRevenue / tablesPaid),
      products: [...products.values()].sort(
        (a, b) => b.quantity - a.quantity || b.revenue - a.revenue,
      ),
    });
  }

  return number;
}
