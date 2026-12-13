import type { Request, Response } from "express";
import { MenuItem } from "../models/MenuItem.js";
import {
  KITCHEN_ALERT_TYPES,
  Order,
  type KitchenAlertType,
} from "../models/Order.js";
import { Notification } from "../models/Notification.js";
import { Table, type TableStatus } from "../models/Table.js";
import { formatTableLabel } from "../utils/formatTableLabel.js";
import { HttpError } from "../utils/httpError.js";
import {
  cooldownRetryAt,
  ensureTableSession,
  isTableOpenForCustomers,
  markTableWaiting,
  REQUEST_COOLDOWN_MS,
} from "../utils/tableSession.js";
import { assertTableToken } from "../utils/tableQr.js";
import {
  FLOOR_ROOMS,
  orderRooms,
  SOCKET_EVENTS,
  SOCKET_ROOMS,
  tableRoom,
} from "../sockets/events.js";
import { emitTo } from "../sockets/io.js";
import { startOfDay } from "../utils/salesStats.js";

/**
 * Línea recibida del navegador. Solo `dishId` y `quantity` se tienen en cuenta:
 * el nombre y el precio salen siempre de la carta guardada.
 */
type LineBody = {
  dishId: number;
  quantity: number;
};

/** Cantidad máxima de un mismo plato en una línea. */
const MAX_LINE_QUANTITY = 99;

/** Intentos máximos al asignar el número de ronda con peticiones simultáneas. */
const ORDER_NUMBER_ATTEMPTS = 5;

/** Texto que lee el camarero al recibir cada incidencia de cocina. */
const WAITER_KITCHEN_ALERT_MESSAGE: Record<KitchenAlertType, string> = {
  falta_producto: "No pueden preparar un plato. Avisa a la mesa.",
  repitiendo: "Están rehaciendo un plato. Tardará un poco más.",
  venir_cocina: "Te necesitan en el pase. Acércate a cocina.",
};

async function nextOrderNumber(): Promise<number> {
  const last = await Order.findOne().sort({ number: -1 }).select("number").lean();
  return (last?.number ?? 0) + 1;
}

/** Indica si un error de MongoDB es una clave duplicada (`E11000`). */
function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === 11000
  );
}

/**
 * Crea una ronda con el siguiente número correlativo.
 *
 * El índice único de `number` impide repetirlo; si dos peticiones simultáneas
 * calculan el mismo número, la perdedora lo recalcula y vuelve a intentarlo.
 *
 * @param doc - Datos de la ronda sin el número.
 * @returns La ronda guardada.
 * @throws Error si falla el guardado o se agotan los intentos.
 */
async function createOrderWithNumber(
  doc: Record<string, unknown>,
) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await Order.create({ ...doc, number: await nextOrderNumber() });
    } catch (err) {
      if (!isDuplicateKeyError(err) || attempt >= ORDER_NUMBER_ATTEMPTS) {
        throw err;
      }
    }
  }
}

/**
 * Resuelve mesa por `_id` de plano (`I04`) o por número visible de la URL (`/mesa/4`).
 */
async function resolveTable(tableParam: string) {
  let table = await Table.findById(tableParam);
  if (!table && /^\d+$/.test(tableParam)) {
    table = await Table.findOne({ number: Number(tableParam) });
  }
  if (!table) {
    throw new HttpError(404, "Mesa no encontrada");
  }
  return table;
}

/**
 * Como {@link resolveTable}, pero para el cliente: exige el token del QR de la mesa.
 *
 * @throws HttpError 404 si la mesa no existe.
 * @throws HttpError 403 si falta el token o no coincide.
 */
async function resolveCustomerTable(req: Request) {
  const table = await resolveTable(String(req.params.id ?? ""));
  assertTableToken(table, req);
  return table;
}

/**
 * Como {@link resolveCustomerTable}, pero exige que la mesa tenga una visita abierta.
 *
 * @throws HttpError 403 si falta el token o la mesa está libre, reservada o en limpieza.
 */
async function resolveOpenTable(req: Request) {
  const table = await resolveCustomerTable(req);
  if (!isTableOpenForCustomers(table.status)) {
    throw new HttpError(403, "El menú de esta mesa aún no está disponible");
  }
  return table;
}

/**
 * Rechaza una petición de la mesa repetida antes de que acabe el tiempo de espera.
 *
 * @param requestedAt - Momento de la última petición del mismo tipo.
 * @param reason - Frase que abre el mensaje de error.
 * @throws HttpError 429 si no han pasado aún {@link REQUEST_COOLDOWN_MS} desde la última petición.
 */
function assertCooldownElapsed(
  requestedAt: Date | null | undefined,
  reason: string,
): void {
  const retryAt = cooldownRetryAt(requestedAt);
  if (!retryAt) return;
  const minutes = Math.ceil((retryAt.getTime() - Date.now()) / 60_000);
  throw new HttpError(
    429,
    `${reason} Podrás volver a intentarlo en ${minutes} min.`,
  );
}

/**
 * Devuelve la mesa a su estado anterior cuando una ronda rechazada era la única
 * que la mantenía en `esperando`.
 *
 * Si la visita ya tiene rondas servidas la mesa vuelve a `servido`; si no, a `decidiendo`.
 * No hace nada si quedan rondas por confirmar o en cocina.
 *
 * @param tableId - `_id` de la mesa.
 * @param sessionId - Visita de la ronda rechazada.
 * @returns El nuevo estado de la mesa, o `null` si no ha cambiado.
 */
async function revertTableWaiting(
  tableId: string,
  sessionId: string | null | undefined,
): Promise<TableStatus | null> {
  const table = await Table.findById(tableId);
  if (!table || table.status !== "esperando") return null;

  const visit = { tableId, ...(sessionId ? { sessionId } : {}) };
  const stillActive = await Order.exists({
    ...visit,
    status: { $in: ["por_confirmar", "en_cocina"] },
  });
  if (stillActive) return null;

  const alreadyServed = await Order.exists({
    ...visit,
    status: { $in: ["servido", "pagado"] },
  });
  table.status = alreadyServed ? "servido" : "decidiendo";
  table.statusChangedAt = new Date();
  await table.save();
  return table.status;
}

/**
 * Indica si la carta de una mesa está habilitada para los clientes.
 *
 * Devuelve también cuándo podrá la mesa repetir el aviso de ayuda y la petición
 * de cuenta (`null` si ya puede).
 */
export async function getTableAccess(
  req: Request,
  res: Response,
): Promise<void> {
  const table = await resolveCustomerTable(req);
  res.json({
    available: isTableOpenForCustomers(table.status),
    status: table.status,
    helpRetryAt: cooldownRetryAt(table.helpRequestedAt)?.toISOString() ?? null,
    billRetryAt: cooldownRetryAt(table.billRequestedAt)?.toISOString() ?? null,
  });
}

/**
 * Convierte las líneas recibidas en líneas de ronda con el nombre y el precio
 * de la carta guardada; los valores que envía el navegador se ignoran.
 *
 * @param lines - Líneas con `dishId` y `quantity`.
 * @returns Líneas listas para guardar, en el mismo orden.
 * @throws HttpError 400 si no hay líneas, el código no existe o la cantidad no es válida.
 * @throws HttpError 409 si un plato no está disponible.
 */
async function buildItems(lines: LineBody[]) {
  if (!Array.isArray(lines) || lines.length === 0) {
    throw new HttpError(400, "La ronda debe incluir al menos un plato");
  }

  for (const line of lines) {
    if (
      !line ||
      !Number.isInteger(line.dishId) ||
      !Number.isInteger(line.quantity) ||
      line.quantity < 1 ||
      line.quantity > MAX_LINE_QUANTITY
    ) {
      throw new HttpError(
        400,
        `Cada plato necesita un código válido y una cantidad entre 1 y ${MAX_LINE_QUANTITY}`,
      );
    }
  }

  const codes = lines.map((l) => l.dishId);
  const menuItems = await MenuItem.find({ code: { $in: codes } }).lean();
  const byCode = new Map(menuItems.map((m) => [m.code, m]));

  return lines.map((line) => {
    const menu = byCode.get(line.dishId);
    if (!menu) {
      throw new HttpError(400, `El plato ${line.dishId} no existe en la carta`);
    }
    if (menu.isAvailable === false || !menu.category) {
      throw new HttpError(409, `"${menu.name}" no está disponible`);
    }
    return {
      dishCode: menu.code,
      name: menu.name,
      price: menu.price,
      quantity: line.quantity,
      done: false,
      soldOut: false,
    };
  });
}

/**
 * Historial de rondas de la visita actual de una mesa (`?mesa=` con el `_id` o el
 * número visible de la URL). Exige el token del QR de la mesa.
 *
 * @throws HttpError 404 si la mesa no existe.
 * @throws HttpError 403 si falta el token o no coincide.
 */
export async function getTableRounds(
  req: Request,
  res: Response,
): Promise<void> {
  const mesa = typeof req.query.mesa === "string" ? req.query.mesa : "";
  if (!mesa) {
    res.json({ rounds: [] });
    return;
  }

  const table = await resolveTable(mesa);
  assertTableToken(table, req);
  const tableNumber = table.number;

  /** Solo la visita actual: el siguiente cliente no debe ver rondas ya cobradas. */
  const visitFilter = table.currentSessionId
    ? { sessionId: table.currentSessionId }
    : { paidAt: { $exists: false } };

  const rounds = await Order.find({ tableNumber, ...visitFilter })
    .sort({ sentAt: 1 })
    .lean();

  res.json({
    rounds: rounds.map((r) => ({
      id: String(r._id),
      number: r.number,
      tableId: r.tableId,
      tableLabel: r.tableLabel,
      tableNumber: r.tableNumber,
      status: r.status,
      sentAt: r.sentAt.toISOString(),
      ...(r.note ? { note: r.note } : {}),
      items: r.items.map((item) => ({
        dishId: item.dishCode,
        name: item.name,
        quantity: item.quantity,
        price: item.price,
      })),
    })),
  });
}

/**
 * Rondas pendientes de confirmar (camarero).
 */
export async function getPendingOrders(
  _req: Request,
  res: Response,
): Promise<void> {
  const orders = await Order.find({ status: "por_confirmar" })
    .sort({ sentAt: 1 })
    .lean();

  res.json({
    orders: orders.map((o) => ({
      id: String(o._id),
      number: o.number,
      tableId: o.tableId,
      tableLabel: o.tableLabel,
      sentAt: o.sentAt.toISOString(),
      ...(o.note ? { note: o.note } : {}),
      items: o.items.map((item) => ({
        dishId: item.dishCode,
        name: item.name,
        quantity: item.quantity,
        price: item.price,
      })),
    })),
  });
}

/**
 * Tickets de cocina: en curso y terminadas del día en curso.
 *
 * Las servidas o cobradas de días anteriores no se devuelven: el KDS solo
 * conserva el histórico del día civil local.
 */
export async function getKitchenTickets(
  _req: Request,
  res: Response,
): Promise<void> {
  const dayStart = startOfDay();
  const [tickets, completed] = await Promise.all([
    Order.find({ status: "en_cocina" }).sort({ sentAt: 1 }).lean(),
    Order.find({
      status: { $in: ["servido", "pagado"] },
      completedAt: { $gte: dayStart },
    })
      .sort({ completedAt: -1 })
      .lean(),
  ]);

  const toTicket = (o: (typeof tickets)[number]) => ({
    id: String(o._id),
    number: o.number,
    tableId: o.tableId,
    tableLabel: o.tableLabel,
    sentAt: o.sentAt.toISOString(),
    ...(o.note ? { note: o.note } : {}),
    alert: o.alert ?? null,
    ...(o.completedAt ? { completedAt: o.completedAt.toISOString() } : {}),
    items: o.items.map((item) => ({
      id: String(item._id),
      name: item.name,
      quantity: item.quantity,
      done: Boolean(item.done),
      soldOut: Boolean(item.soldOut),
    })),
  });

  res.json({
    tickets: tickets.map(toTicket),
    completed: completed.map(toTicket),
  });
}

/**
 * Cliente solicita ayuda.
 */
export async function requestHelp(req: Request, res: Response): Promise<void> {
  const table = await resolveOpenTable(req);
  assertCooldownElapsed(table.helpRequestedAt, "Ya hemos avisado a sala.");
  const requestedAt = new Date();
  table.helpRequestedAt = requestedAt;
  await table.save();

  await Notification.create({
    type: "ayuda",
    tableId: table._id,
    tableLabel: formatTableLabel(table.number),
    message: "La mesa solicita atención.",
    read: false,
  });

  emitTo([SOCKET_ROOMS.waiter], SOCKET_EVENTS.NOTIFICATION_NEW, {
    tableId: String(table._id),
    type: "ayuda",
  });

  res.json({
    ok: true,
    message: "Hemos avisado a sala. Enseguida te atendemos.",
    retryAt: new Date(requestedAt.getTime() + REQUEST_COOLDOWN_MS).toISOString(),
  });
}

/**
 * Cliente solicita la cuenta.
 */
export async function requestBill(req: Request, res: Response): Promise<void> {
  const table = await resolveOpenTable(req);
  assertCooldownElapsed(table.billRequestedAt, "Ya has pedido la cuenta.");
  const requestedAt = new Date();
  table.billRequestedAt = requestedAt;
  ensureTableSession(table);
  table.status = "cuenta";
  table.statusChangedAt = requestedAt;
  await table.save();

  await Notification.create({
    type: "cuenta",
    tableId: table._id,
    tableLabel: formatTableLabel(table.number),
    message: "La mesa ha pedido la cuenta.",
    read: false,
  });

  const tableKey = String(table._id);
  emitTo([SOCKET_ROOMS.waiter], SOCKET_EVENTS.NOTIFICATION_NEW, {
    tableId: tableKey,
    type: "cuenta",
  });
  emitTo(FLOOR_ROOMS, SOCKET_EVENTS.TABLE_STATUS, {
    tableId: tableKey,
    status: table.status,
  });
  emitTo([SOCKET_ROOMS.backoffice], SOCKET_EVENTS.STATS_UPDATED, { ok: true });

  res.json({
    ok: true,
    message: "Cuenta solicitada. Enseguida te atendemos.",
    retryAt: new Date(requestedAt.getTime() + REQUEST_COOLDOWN_MS).toISOString(),
  });
}

/**
 * Cliente envía una ronda (varios platos en un pedido).
 */
export async function sendRound(req: Request, res: Response): Promise<void> {
  const table = await resolveOpenTable(req);
  const note =
    typeof req.body?.note === "string" && req.body.note.trim()
      ? req.body.note.trim()
      : undefined;
  const items = await buildItems(req.body?.items as LineBody[]);
  const tableLabel = formatTableLabel(table.number);

  const sessionId = ensureTableSession(table);

  const orderDoc = {
    tableId: table._id,
    tableLabel,
    tableNumber: table.number,
    sessionId,
    status: "por_confirmar" as const,
    ...(note ? { note } : {}),
    alert: null,
    sentAt: new Date(),
    items,
  };

  const order = await createOrderWithNumber(orderDoc);

  markTableWaiting(table);
  await table.save();

  await Notification.create({
    type: "nuevo_pedido",
    tableId: table._id,
    tableLabel,
    message: "Nueva ronda pendiente de confirmar.",
    read: false,
  });

  const tableKey = String(table._id);
  const orderPayload = {
    orderId: String(order._id),
    tableId: tableKey,
    status: order.status,
  };
  emitTo(
    [SOCKET_ROOMS.waiter, tableRoom(tableKey)],
    SOCKET_EVENTS.ORDER_NEW,
    orderPayload,
  );
  emitTo([SOCKET_ROOMS.waiter], SOCKET_EVENTS.NOTIFICATION_NEW, {
    tableId: tableKey,
    type: "nuevo_pedido",
  });
  emitTo(FLOOR_ROOMS, SOCKET_EVENTS.TABLE_STATUS, {
    tableId: tableKey,
    status: table.status,
  });
  emitTo([SOCKET_ROOMS.backoffice], SOCKET_EVENTS.STATS_UPDATED, { ok: true });

  res.status(201).json({
    ok: true,
    id: String(order._id),
    number: order.number,
    status: order.status,
    message: "Pedido enviado. El camarero lo confirmará en breve.",
  });
}

/**
 * Camarero envía comanda manual directo a cocina.
 */
export async function sendManualRound(
  req: Request,
  res: Response,
): Promise<void> {
  const tableId = String(req.params.id ?? "");
  const table = await resolveTable(tableId);
  const note =
    typeof req.body?.note === "string" && req.body.note.trim()
      ? req.body.note.trim()
      : undefined;
  const items = await buildItems(req.body?.items as LineBody[]);
  const tableLabel = formatTableLabel(table.number);

  const sessionId = ensureTableSession(table);

  const orderDoc = {
    tableId: table._id,
    tableLabel,
    tableNumber: table.number,
    sessionId,
    status: "en_cocina" as const,
    ...(note ? { note } : {}),
    alert: null,
    sentAt: new Date(),
    items,
  };

  const order = await createOrderWithNumber(orderDoc);

  markTableWaiting(table);
  await table.save();

  const tableKey = String(table._id);
  emitTo(orderRooms(tableKey), SOCKET_EVENTS.ORDER_STATUS, {
    orderId: String(order._id),
    tableId: tableKey,
    status: order.status,
  });
  emitTo(FLOOR_ROOMS, SOCKET_EVENTS.TABLE_STATUS, {
    tableId: tableKey,
    status: table.status,
  });
  emitTo([SOCKET_ROOMS.backoffice], SOCKET_EVENTS.STATS_UPDATED, { ok: true });

  res.status(201).json({
    ok: true,
    id: String(order._id),
    number: order.number,
    status: "en_cocina" as const,
    message: "Comanda enviada a cocina.",
  });
}

/**
 * Camarero confirma ronda → cocina.
 */
export async function confirmRound(
  req: Request,
  res: Response,
): Promise<void> {
  const orderId = String(req.params.id ?? "");
  const order = await Order.findById(orderId);
  if (!order) {
    throw new HttpError(404, "Ronda no encontrada");
  }
  if (order.status !== "por_confirmar") {
    throw new HttpError(409, "La ronda no está pendiente de confirmar");
  }

  if (Array.isArray(req.body?.items) && req.body.items.length > 0) {
    const built = await buildItems(req.body.items as LineBody[]);
    order.set("items", built);
  }

  if (typeof req.body?.note === "string") {
    const trimmed = req.body.note.trim();
    order.note = trimmed.length > 0 ? trimmed : undefined;
  }

  order.status = "en_cocina";
  order.alert = null;
  await order.save();

  const tableKey = String(order.tableId);
  const table = await Table.findById(tableKey);
  if (table && markTableWaiting(table)) {
    await table.save();
    emitTo(FLOOR_ROOMS, SOCKET_EVENTS.TABLE_STATUS, {
      tableId: tableKey,
      status: table.status,
    });
  }

  emitTo(orderRooms(tableKey), SOCKET_EVENTS.ORDER_STATUS, {
    orderId: String(order._id),
    tableId: tableKey,
    status: order.status,
  });
  emitTo([SOCKET_ROOMS.backoffice], SOCKET_EVENTS.STATS_UPDATED, { ok: true });

  res.json({
    ok: true,
    status: "en_cocina",
    message: "Pedido confirmado y enviado a cocina.",
  });
}

/**
 * Camarero rechaza ronda.
 */
export async function rejectRound(req: Request, res: Response): Promise<void> {
  const orderId = String(req.params.id ?? "");
  const order = await Order.findById(orderId);
  if (!order) {
    throw new HttpError(404, "Ronda no encontrada");
  }
  if (order.status !== "por_confirmar") {
    throw new HttpError(409, "La ronda no está pendiente de confirmar");
  }

  order.status = "cancelado";
  await order.save();

  const tableKey = String(order.tableId);
  const revertedStatus = await revertTableWaiting(tableKey, order.sessionId);
  if (revertedStatus) {
    emitTo(FLOOR_ROOMS, SOCKET_EVENTS.TABLE_STATUS, {
      tableId: tableKey,
      status: revertedStatus,
    });
  }
  emitTo(orderRooms(tableKey), SOCKET_EVENTS.ORDER_STATUS, {
    orderId: String(order._id),
    tableId: tableKey,
    status: order.status,
  });

  res.json({
    ok: true,
    status: "cancelado",
    message: "Pedido rechazado.",
  });
}

/**
 * Cocina marca un plato como hecho / pendiente.
 */
export async function patchOrderItem(
  req: Request,
  res: Response,
): Promise<void> {
  const orderId = String(req.params.id ?? "");
  const itemId = String(req.params.itemId ?? "");
  const done = req.body?.done;

  if (typeof done !== "boolean") {
    throw new HttpError(400, "Body inválido: se requiere done boolean");
  }

  const order = await Order.findById(orderId);
  if (!order) {
    throw new HttpError(404, "Ronda no encontrada");
  }

  const item = order.items.id(itemId);
  if (!item) {
    throw new HttpError(404, "Ítem no encontrado");
  }

  item.done = done;
  await order.save();

  emitTo([SOCKET_ROOMS.kitchen], SOCKET_EVENTS.ORDER_ITEM_DONE, {
    orderId: String(order._id),
    itemId,
    done,
  });

  res.json({ ok: true, message: "Ítem actualizado" });
}

/**
 * Cocina asigna o limpia alerta de incidencia.
 */
export async function patchOrderAlert(
  req: Request,
  res: Response,
): Promise<void> {
  const orderId = String(req.params.id ?? "");
  const alertRaw = req.body?.alert;

  let alert: KitchenAlertType | null = null;
  if (alertRaw !== null && alertRaw !== undefined && alertRaw !== "") {
    if (!KITCHEN_ALERT_TYPES.includes(alertRaw as KitchenAlertType)) {
      throw new HttpError(400, "Tipo de alerta inválido");
    }
    alert = alertRaw as KitchenAlertType;
  }

  const order = await Order.findById(orderId);
  if (!order) {
    throw new HttpError(404, "Ronda no encontrada");
  }

  order.alert = alert;
  await order.save();

  if (alert) {
    await Notification.create({
      type: "incidencia_cocina",
      tableId: order.tableId,
      tableLabel: order.tableLabel,
      message: WAITER_KITCHEN_ALERT_MESSAGE[alert],
      read: false,
      kitchenAlert: alert,
    });
  }

  const tableKey = String(order.tableId);
  emitTo(
    [SOCKET_ROOMS.waiter, SOCKET_ROOMS.kitchen],
    SOCKET_EVENTS.ORDER_ALERT,
    {
      orderId: String(order._id),
      tableId: tableKey,
      alert,
    },
  );
  if (alert) {
    emitTo([SOCKET_ROOMS.waiter], SOCKET_EVENTS.NOTIFICATION_NEW, {
      tableId: tableKey,
      type: "incidencia_cocina",
    });
  }

  res.json({ ok: true, message: "Alerta actualizada", alert });
}

/**
 * Cocina marca la ronda como servida / terminada.
 */
export async function completeRound(
  req: Request,
  res: Response,
): Promise<void> {
  const orderId = String(req.params.id ?? "");
  const order = await Order.findById(orderId);
  if (!order) {
    throw new HttpError(404, "Ronda no encontrada");
  }

  if (order.status !== "en_cocina") {
    throw new HttpError(409, "La ronda no está en cocina");
  }

  /** Si la mesa se cobró mientras cocina terminaba, la ronda cierra ya como pagada. */
  order.status = order.paidAt ? "pagado" : "servido";
  order.completedAt = new Date();
  order.alert = null;
  await order.save();

  await Notification.create({
    type: "plato_listo",
    tableId: order.tableId,
    tableLabel: order.tableLabel,
    message: "La comanda está lista para servir.",
    read: false,
  });

  const tableKey = String(order.tableId);
  emitTo(orderRooms(tableKey), SOCKET_EVENTS.ORDER_STATUS, {
    orderId: String(order._id),
    tableId: tableKey,
    status: order.status,
  });
  emitTo([SOCKET_ROOMS.waiter], SOCKET_EVENTS.NOTIFICATION_NEW, {
    tableId: tableKey,
    type: "plato_listo",
  });
  emitTo([SOCKET_ROOMS.backoffice], SOCKET_EVENTS.STATS_UPDATED, { ok: true });

  res.json({ ok: true, status: "servido", message: "Comanda terminada" });
}

/**
 * Cocina restaura una terminada a en cocina.
 */
export async function restoreRound(
  req: Request,
  res: Response,
): Promise<void> {
  const orderId = String(req.params.id ?? "");
  const order = await Order.findById(orderId);
  if (!order) {
    throw new HttpError(404, "Ronda no encontrada");
  }

  if (order.status !== "servido") {
    throw new HttpError(
      409,
      order.status === "pagado"
        ? "La comanda ya está cobrada y no se puede restaurar"
        : "Solo se pueden restaurar las comandas servidas",
    );
  }

  order.status = "en_cocina";
  order.set("completedAt", null);
  await order.save();

  const tableKey = String(order.tableId);
  emitTo(orderRooms(tableKey), SOCKET_EVENTS.ORDER_STATUS, {
    orderId: String(order._id),
    tableId: tableKey,
    status: order.status,
  });
  emitTo([SOCKET_ROOMS.backoffice], SOCKET_EVENTS.STATS_UPDATED, { ok: true });

  res.json({ ok: true, status: "en_cocina", message: "Comanda restaurada" });
}
