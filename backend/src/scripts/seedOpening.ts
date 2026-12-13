/**
 * ============================================================
 * SEED DEL RESTAURANTE A PUNTO DE ABRIR (APERTURA)
 * ============================================================
 */
import { connectDB, disconnectDB } from "../config/db.js";
import {
  categoriesMock,
  dishesMock,
  staffMock,
  tablesMock,
  zonesMock,
} from "../data/mock.js";
import { Category } from "../models/Category.js";
import { MenuItem } from "../models/MenuItem.js";
import { Notification } from "../models/Notification.js";
import { Order } from "../models/Order.js";
import {
  SETTINGS_KEY,
  Settings,
  saveKitchenPinHash,
} from "../models/Settings.js";
import { Shift } from "../models/Shift.js";
import { Staff } from "../models/Staff.js";
import { Table } from "../models/Table.js";
import { TablePayment } from "../models/TablePayment.js";
import { Zone } from "../models/Zone.js";
import { hashPin } from "../utils/password.js";
import {
  HISTORY_DAYS_BACK,
  seedHistory,
  type DishRef,
} from "./seedHistory.js";

/**
 * Vacía el servicio y deja el restaurante a punto de abrir.
 * Conserva carta, plano y empleados, y añade el historial de días anteriores
 * (cobros y cierres de turno). No crea rondas, avisos ni cobros de hoy.
 *
 * @throws Error si el mock referencia una categoría inexistente.
 */
async function seedOpening(): Promise<void> {
  await connectDB();
  const now = Date.now();

  console.log("[seed:apertura] Limpiando colecciones…");
  await Promise.all([
    Notification.deleteMany({}),
    Order.deleteMany({}),
    Table.deleteMany({}),
    Zone.deleteMany({}),
    MenuItem.deleteMany({}),
    Category.deleteMany({}),
    Staff.deleteMany({}),
    Shift.deleteMany({}),
    TablePayment.deleteMany({}),
    Settings.deleteMany({}),
  ]);

  console.log("[seed:apertura] Ajustes…");
  await Settings.create({ key: SETTINGS_KEY, restaurantName: "Lumbre" });

  console.log("[seed:apertura] Staff…");
  let receptionId: string | undefined;
  let receptionName = "Recepción";
  const kitchenPin = staffMock.find((s) => s.role === "cocina")?.pin;
  const kitchenPinHash = kitchenPin ? await hashPin(kitchenPin) : undefined;
  for (const s of staffMock) {
    const pinHash =
      s.role === "cocina" && kitchenPinHash
        ? kitchenPinHash
        : await hashPin(s.pin);
    const doc = await Staff.create({
      name: s.name,
      phone: s.phone,
      pinHash,
      role: s.role,
      imageUrl: s.imageUrl,
      active: true,
      createdAt: new Date(now - s.daysAgo * 86_400_000),
    });
    if (s.role === "recepcion" && !receptionId) {
      receptionId = String(doc._id);
      receptionName = doc.name;
    }
  }
  if (kitchenPinHash) await saveKitchenPinHash(kitchenPinHash);

  console.log("[seed:apertura] Carta…");
  const categoryIdBySlug = new Map<string, string>();
  for (const [index, cat] of categoriesMock.entries()) {
    const doc = await Category.create({
      slug: cat.slug,
      name: cat.name,
      color: cat.color,
      sortOrder: index,
      active: true,
    });
    categoryIdBySlug.set(cat.slug, String(doc._id));
  }

  const dishByCode = new Map<number, DishRef>();
  for (const dish of dishesMock) {
    const categoryId = categoryIdBySlug.get(dish.categorySlug);
    if (!categoryId) {
      throw new Error(`Categoría no encontrada: ${dish.categorySlug}`);
    }
    await MenuItem.create({
      code: dish.code,
      name: dish.name,
      price: dish.price,
      category: categoryId,
      imageUrl: dish.imageUrl,
      isAvailable: dish.isAvailable,
    });
    dishByCode.set(dish.code, {
      name: dish.name,
      price: dish.price,
    });
  }

  console.log("[seed:apertura] Zonas y muros…");
  for (const [index, zone] of zonesMock.entries()) {
    await Zone.create({
      slug: zone.slug,
      name: zone.name,
      sortOrder: index,
      walls: zone.walls,
    });
  }

  console.log("[seed:apertura] Mesas libres…");
  for (const t of tablesMock) {
    await Table.create({
      _id: t.id,
      number: t.number,
      capacity: t.capacity,
      shape: t.shape,
      zone: t.zone,
      position: t.position,
      ...(t.orientation ? { orientation: t.orientation } : {}),
      status: "libre",
      guestCount: 0,
      statusChangedAt: new Date(now),
    });
  }

  console.log("[seed:apertura] Historial de días anteriores…");
  await seedHistory({
    now,
    dishByCode,
    firstNumber: 1,
    firstDaysAgo: 1,
    lastDaysAgo: HISTORY_DAYS_BACK,
    ...(receptionId ? { receptionId } : {}),
    receptionName,
  });

  console.log("[seed:apertura] Completado. Restaurante a punto de abrir.");
  console.log(
    `  Staff: ${staffMock.length} | Categorías: ${categoriesMock.length} | Platos: ${dishesMock.length}`,
  );
  console.log(`  Mesas libres: ${tablesMock.length} | Rondas: 0 | Avisos: 0`);

  await disconnectDB();
}

seedOpening().catch(async (err: unknown) => {
  console.error("[seed:apertura] Error:", err);
  try {
    await disconnectDB();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
