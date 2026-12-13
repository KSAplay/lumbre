import { randomUUID } from "node:crypto";
import type { HydratedDocument } from "mongoose";
import { Order } from "../models/Order.js";
import type { TableDocument, TableStatus } from "../models/Table.js";
import { TablePayment } from "../models/TablePayment.js";
import { roundCurrency } from "./money.js";

type TableDoc = HydratedDocument<TableDocument>;

/** Estados en los que la mesa tiene una visita abierta. */
export const OCCUPIED_STATUSES = [
  "decidiendo",
  "esperando",
  "servido",
  "cuenta",
] as const;

/**
 * Cambios de estado que el personal puede pedir a mano, por estado de origen.
 *
 * Las rondas del cliente y del camarero mueven la mesa a `esperando` por su cuenta.
 * `cuenta` solo sale hacia `limpiando`, que es el momento en que se registra el cobro.
 * `decidiendo` puede volver a `libre` para deshacer una ocupación hecha por error:
 * en ese estado la visita aún no tiene rondas activas ni servidas.
 */
export const TABLE_TRANSITIONS: Record<TableStatus, readonly TableStatus[]> = {
  libre: ["decidiendo", "reservada"],
  reservada: ["decidiendo", "libre"],
  decidiendo: ["esperando", "cuenta", "libre"],
  esperando: ["servido", "cuenta"],
  servido: ["esperando", "cuenta"],
  cuenta: ["limpiando"],
  limpiando: ["libre"],
};

/** Estados desde los que una ronda nueva devuelve la mesa a `esperando`. */
const WAITING_FROM_STATUSES: readonly TableStatus[] = [
  "libre",
  "decidiendo",
  "servido",
];

/**
 * Pone la mesa en `esperando` cuando entra una ronda y su estado lo permite.
 * No guarda el documento: el llamador decide cuándo persistir.
 *
 * @param table - Mesa que recibe la ronda.
 * @returns `true` si el estado ha cambiado.
 */
export function markTableWaiting(table: TableDoc): boolean {
  if (!WAITING_FROM_STATUSES.includes(table.status)) return false;
  table.status = "esperando";
  table.statusChangedAt = new Date();
  return true;
}

/** Tiempo mínimo entre dos avisos de ayuda, o dos peticiones de cuenta, de una mesa (5 min). */
export const REQUEST_COOLDOWN_MS = 5 * 60_000;

/**
 * Calcula cuándo podrá repetir una mesa un aviso de ayuda o una petición de cuenta.
 *
 * @param requestedAt - Momento de la última petición, si la hubo.
 * @returns Fecha a partir de la cual se admite otra petición, o `null` si ya se admite.
 */
export function cooldownRetryAt(
  requestedAt: Date | null | undefined,
): Date | null {
  if (!requestedAt) return null;
  const retryAt = new Date(requestedAt.getTime() + REQUEST_COOLDOWN_MS);
  return retryAt.getTime() > Date.now() ? retryAt : null;
}

/**
 * Indica si los clientes pueden usar la carta de una mesa en ese estado.
 *
 * @param status - Estado actual de la mesa.
 * @returns `true` solo cuando la mesa tiene una visita abierta.
 */
export function isTableOpenForCustomers(status: string): boolean {
  return (OCCUPIED_STATUSES as readonly string[]).includes(status);
}

/**
 * Asigna un identificador de visita a la mesa si aún no tiene uno.
 * No guarda el documento: el llamador decide cuándo persistir.
 *
 * @returns El `sessionId` vigente de la mesa.
 */
export function ensureTableSession(table: TableDoc): string {
  if (table.currentSessionId) return table.currentSessionId;
  const sessionId = randomUUID();
  table.set("currentSessionId", sessionId);
  return sessionId;
}

/**
 * Cierra económicamente la visita de una mesa.
 *
 * Las rondas sin confirmar se cancelan; las confirmadas reciben `paidAt` y,
 * si ya estaban servidas, pasan a `pagado`. Las que siguen en cocina mantienen
 * su estado para que el KDS pueda terminarlas. Se guarda un {@link TablePayment}
 * con el importe total aunque la visita no tenga rondas.
 *
 * @param staffId - Empleado que marca la mesa como pagada; opcional.
 * @returns Importe total cobrado en euros.
 */
export async function registerTablePayment(
  table: TableDoc,
  staffId?: string,
): Promise<number> {
  const paidAt = new Date();
  const openFilter = {
    tableId: table._id,
    paidAt: { $exists: false },
  };

  await Order.updateMany(
    { ...openFilter, status: "por_confirmar" },
    { $set: { status: "cancelado" } },
  );

  const orders = await Order.find({
    ...openFilter,
    status: { $in: ["en_cocina", "servido"] },
  }).lean();

  const total = orders.reduce(
    (sum, order) =>
      sum +
      order.items.reduce((acc, item) => acc + item.price * item.quantity, 0),
    0,
  );

  if (orders.length > 0) {
    const ids = orders.map((o) => o._id);
    await Order.updateMany({ _id: { $in: ids } }, { $set: { paidAt } });
    await Order.updateMany(
      { _id: { $in: ids }, status: "servido" },
      { $set: { status: "pagado" } },
    );
  }

  await TablePayment.create({
    tableId: table._id,
    tableNumber: table.number,
    ...(table.currentSessionId ? { sessionId: table.currentSessionId } : {}),
    guestCount: table.guestCount,
    total: roundCurrency(total),
    orders: orders.map((o) => o._id),
    ...(staffId ? { paidBy: staffId } : {}),
    paidAt,
  });

  return total;
}
