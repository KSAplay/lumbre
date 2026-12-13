import type { Request, Response } from "express";
import {
  Table,
  TABLE_ORIENTATIONS,
  TABLE_SHAPES,
  TABLE_STATUSES,
  type TableOrientation,
  type TableShape,
  type TableStatus,
} from "../models/Table.js";
import { WALL_ICONS, Zone, ZONE_SLUGS, type ZoneSlug } from "../models/Zone.js";
import { HttpError } from "../utils/httpError.js";
import {
  ensureTableSession,
  OCCUPIED_STATUSES,
  registerTablePayment,
  TABLE_TRANSITIONS,
} from "../utils/tableSession.js";
import {
  FLOOR_ROOMS,
  orderRooms,
  SOCKET_EVENTS,
  SOCKET_ROOMS,
  tableRoom,
} from "../sockets/events.js";
import { emitTo } from "../sockets/io.js";

type FloorTablePayload = {
  id: string;
  number: number;
  capacity: number;
  shape: string;
  zone: string;
  position: { x: number; y: number };
  orientation?: string;
  status: string;
  guestCount: number;
  statusChangedAt: number;
  reservation?: { guestName: string; time: string };
  currentSessionId?: string;
  /** Solo se devuelve a recepción, que genera el QR de la mesa. */
  qrToken?: string;
};

type FloorWallPayload = {
  id: string;
  zone: string;
  x: number;
  y: number;
  width: number;
  height: number;
  name?: string;
  icon?: string;
  shape?: string;
  rotation?: number;
  corners?: {
    nw: string;
    ne: string;
    se: string;
    sw: string;
  };
};

/**
 * Devuelve el plano de sala (mesas + muros aplanados por zona).
 * El `qrToken` de cada mesa solo se incluye para el rol `recepcion`.
 */
export async function getFloorPlan(
  req: Request,
  res: Response,
): Promise<void> {
  const includeQrToken = req.staff?.role === "recepcion";
  const [tables, zones] = await Promise.all([
    Table.find().sort({ number: 1 }).lean(),
    Zone.find().sort({ sortOrder: 1 }).lean(),
  ]);

  const walls: FloorWallPayload[] = zones.flatMap((zone) =>
    (zone.walls ?? []).map((wall) => ({
      id: wall.id,
      zone: zone.slug,
      x: wall.x,
      y: wall.y,
      width: wall.width,
      height: wall.height,
      ...(wall.name ? { name: wall.name } : {}),
      ...(wall.icon ? { icon: wall.icon } : {}),
      ...(wall.shape ? { shape: wall.shape } : {}),
      ...(wall.rotation !== undefined && wall.rotation !== null
        ? { rotation: wall.rotation }
        : {}),
      ...(wall.corners ? { corners: wall.corners } : {}),
    })),
  );

  const mappedTables: FloorTablePayload[] = tables.map((t) => ({
    id: t._id,
    number: t.number,
    capacity: t.capacity,
    shape: t.shape,
    zone: t.zone,
    position: t.position,
    ...(t.orientation ? { orientation: t.orientation } : {}),
    status: t.status,
    guestCount: t.guestCount,
    statusChangedAt: new Date(t.statusChangedAt).getTime(),
    ...(t.reservation
      ? {
          reservation: {
            guestName: t.reservation.guestName,
            time: t.reservation.time,
          },
        }
      : {}),
    ...(t.currentSessionId ? { currentSessionId: t.currentSessionId } : {}),
    ...(includeQrToken && t.qrToken ? { qrToken: t.qrToken } : {}),
  }));

  res.json({ tables: mappedTables, walls });
}

/** Estados en los que una mesa admite cambios de capacidad, forma y comensales, y se puede quitar del plano. */
const EDITABLE_STATUSES: readonly TableStatus[] = ["libre", "reservada"];

/** Datos de una mesa que recepción envía al guardar el plano. */
type TablePlanInput = {
  id: string;
  number: number;
  capacity: number;
  shape: TableShape;
  zone: ZoneSlug;
  position: { x: number; y: number };
  orientation?: TableOrientation;
  guestCount: number;
};

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * Valida una mesa del cuerpo de `PUT /plano`.
 *
 * @returns La mesa tipada, con `zone` en minúsculas.
 * @throws HttpError 400 si falta algún dato o no es válido.
 */
function parseTablePlan(raw: unknown): TablePlanInput {
  if (!raw || typeof raw !== "object") {
    throw new HttpError(400, "Mesa inválida en el plano");
  }
  const t = raw as Partial<Record<keyof TablePlanInput, unknown>> & {
    position?: { x?: unknown; y?: unknown };
  };
  if (typeof t.id !== "string" || !t.id.trim()) {
    throw new HttpError(400, "Cada mesa necesita un id");
  }
  if (!Number.isInteger(t.number) || (t.number as number) < 1) {
    throw new HttpError(400, `Número de mesa inválido en ${t.id}`);
  }
  if (
    !Number.isInteger(t.capacity) ||
    (t.capacity as number) < 1 ||
    (t.capacity as number) > 20
  ) {
    throw new HttpError(400, `La capacidad de la mesa ${t.number} debe estar entre 1 y 20`);
  }
  if (!TABLE_SHAPES.includes(t.shape as (typeof TABLE_SHAPES)[number])) {
    throw new HttpError(400, `Forma de mesa inválida: ${String(t.shape)}`);
  }
  const zone = String(t.zone ?? "").toLowerCase();
  if (!(ZONE_SLUGS as readonly string[]).includes(zone)) {
    throw new HttpError(400, `Zona desconocida: ${zone}`);
  }
  if (!t.position || !isFiniteNumber(t.position.x) || !isFiniteNumber(t.position.y)) {
    throw new HttpError(400, `Posición inválida en la mesa ${t.number}`);
  }
  const orientation = TABLE_ORIENTATIONS.includes(
    t.orientation as (typeof TABLE_ORIENTATIONS)[number],
  )
    ? (t.orientation as TableOrientation)
    : undefined;
  const guestCount = Number.isInteger(t.guestCount)
    ? Math.min(20, Math.max(0, t.guestCount as number))
    : 0;

  return {
    id: t.id.trim(),
    number: t.number as number,
    capacity: t.capacity as number,
    shape: t.shape as TableShape,
    zone: zone as ZoneSlug,
    position: { x: t.position.x, y: t.position.y },
    ...(orientation ? { orientation } : {}),
    guestCount,
  };
}

/**
 * Valida un muro del cuerpo de `PUT /plano`.
 *
 * @throws HttpError 400 si falta algún dato, la zona es desconocida o el icono no existe.
 */
function parseWallPlan(raw: unknown): FloorWallPayload {
  if (!raw || typeof raw !== "object") {
    throw new HttpError(400, "Muro inválido en el plano");
  }
  const w = raw as FloorWallPayload;
  if (typeof w.id !== "string" || !w.id || typeof w.zone !== "string") {
    throw new HttpError(400, "Cada muro necesita id y zone");
  }
  const zone = w.zone.toLowerCase();
  if (!(ZONE_SLUGS as readonly string[]).includes(zone)) {
    throw new HttpError(400, `Zona desconocida: ${zone}`);
  }
  if (
    !isFiniteNumber(w.x) ||
    !isFiniteNumber(w.y) ||
    !isFiniteNumber(w.width) ||
    !isFiniteNumber(w.height)
  ) {
    throw new HttpError(400, `Medidas inválidas en el muro ${w.id}`);
  }
  if (w.icon !== undefined && !(WALL_ICONS as readonly string[]).includes(w.icon)) {
    throw new HttpError(400, `Icono de muro inválido: ${w.icon}`);
  }
  return { ...w, zone };
}

/**
 * Guarda la geometría del plano desde el modo edición de recepción.
 * Body: `{ tables, walls }`.
 *
 * Nunca toca el estado en vivo de las mesas (`status`, `reservation`, visita en curso):
 * - Mesa existente: se actualizan siempre `position` y `orientation`; `capacity`,
 *   `shape` y `guestCount` solo si la mesa está libre o reservada.
 * - Mesa nueva: se crea libre.
 * - Mesa ausente del cuerpo: se elimina, salvo que tenga una visita abierta.
 *
 * @throws HttpError 400 si el cuerpo no es válido.
 * @throws HttpError 409 si se quita una mesa ocupada o se repite un número de mesa.
 */
export async function putFloorPlan(
  req: Request,
  res: Response,
): Promise<void> {
  if (!Array.isArray(req.body?.tables) || !Array.isArray(req.body?.walls)) {
    throw new HttpError(400, "Body inválido: se requieren tables y walls");
  }

  const tables = (req.body.tables as unknown[]).map(parseTablePlan);
  const walls = (req.body.walls as unknown[]).map(parseWallPlan);

  const incomingIds = new Set<string>();
  for (const t of tables) {
    if (incomingIds.has(t.id)) {
      throw new HttpError(400, `Mesa repetida en el plano: ${t.id}`);
    }
    incomingIds.add(t.id);
  }

  const existing = await Table.find().select("number status").lean();
  const existingById = new Map(existing.map((t) => [t._id, t]));

  const blocked = existing.filter(
    (t) => !incomingIds.has(t._id) && !EDITABLE_STATUSES.includes(t.status),
  );
  if (blocked.length > 0) {
    const numbers = blocked.map((t) => t.number).join(", ");
    throw new HttpError(
      409,
      `No se pueden quitar las mesas con visita abierta o en limpieza: ${numbers}`,
    );
  }

  const takenNumbers = new Set(
    existing.filter((t) => incomingIds.has(t._id)).map((t) => t.number),
  );
  for (const t of tables) {
    if (existingById.has(t.id)) continue;
    if (takenNumbers.has(t.number)) {
      throw new HttpError(409, `Ya existe la mesa número ${t.number}`);
    }
    takenNumbers.add(t.number);
  }

  const removedIds = existing
    .filter((t) => !incomingIds.has(t._id))
    .map((t) => t._id);
  if (removedIds.length > 0) {
    await Table.deleteMany({ _id: { $in: removedIds } });
  }

  for (const t of tables) {
    const current = existingById.get(t.id);

    if (!current) {
      await Table.create({
        _id: t.id,
        number: t.number,
        capacity: t.capacity,
        shape: t.shape,
        zone: t.zone,
        position: t.position,
        ...(t.orientation ? { orientation: t.orientation } : {}),
        status: "libre",
        guestCount: t.guestCount,
      });
      continue;
    }

    const editable = EDITABLE_STATUSES.includes(current.status);
    await Table.updateOne(
      { _id: t.id },
      {
        $set: {
          position: t.position,
          ...(t.orientation ? { orientation: t.orientation } : {}),
          ...(editable
            ? {
                capacity: t.capacity,
                shape: t.shape,
                guestCount: t.guestCount,
              }
            : {}),
        },
        ...(t.orientation ? {} : { $unset: { orientation: 1 } }),
      },
      { runValidators: true },
    );
  }

  const wallsByZone = new Map<string, FloorWallPayload[]>();
  for (const w of walls) {
    const list = wallsByZone.get(w.zone) ?? [];
    list.push(w);
    wallsByZone.set(w.zone, list);
  }

  const allZones = await Zone.find().lean();
  for (const zone of allZones) {
    const zoneWalls = wallsByZone.get(zone.slug) ?? [];
    await Zone.updateOne(
      { _id: zone._id },
      {
        walls: zoneWalls.map((w) => ({
          id: w.id,
          x: w.x,
          y: w.y,
          width: w.width,
          height: w.height,
          name: w.name,
          icon: w.icon,
          shape: w.shape,
          rotation: w.rotation,
          corners: w.corners,
        })),
      },
      { runValidators: true },
    );
  }

  emitTo(FLOOR_ROOMS, SOCKET_EVENTS.FLOOR_UPDATED, { ok: true });
  emitTo([SOCKET_ROOMS.backoffice], SOCKET_EVENTS.STATS_UPDATED, { ok: true });

  res.json({ ok: true, message: "Plano guardado" });
}

/** Hora de una reserva en formato `HH:mm` de 24 horas. */
const RESERVATION_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Longitud máxima del nombre de una reserva. */
const RESERVATION_NAME_MAX = 40;

/**
 * Valida los datos de una reserva recibidos en el body.
 *
 * @param value - Valor de `req.body.reservation`.
 * @returns Nombre y hora de la reserva, ya normalizados.
 * @throws HttpError 400 si falta el nombre, es demasiado largo o la hora no es `HH:mm`.
 */
function parseReservation(value: unknown): { guestName: string; time: string } {
  const raw = (value ?? {}) as { guestName?: unknown; time?: unknown };
  const guestName =
    typeof raw.guestName === "string" ? raw.guestName.trim() : "";
  const time = typeof raw.time === "string" ? raw.time.trim() : "";

  if (!guestName) {
    throw new HttpError(400, "La reserva necesita un nombre");
  }
  if (guestName.length > RESERVATION_NAME_MAX) {
    throw new HttpError(
      400,
      `El nombre de la reserva no puede superar ${RESERVATION_NAME_MAX} caracteres`,
    );
  }
  if (!RESERVATION_TIME_PATTERN.test(time)) {
    throw new HttpError(400, "La hora de la reserva no es válida");
  }
  return { guestName, time };
}

/**
 * Cambia el estado operativo de una mesa.
 * Body: `{ status, guestCount?, reservation? }`; `reservation` (`{ guestName, time }`)
 * es obligatoria al pasar a `reservada`.
 *
 * Solo admite las transiciones de {@link TABLE_TRANSITIONS}; pedir el estado actual no hace nada.
 *
 * @throws HttpError 400 si el estado, los comensales o la reserva no son válidos.
 * @throws HttpError 409 si la transición no está permitida.
 */
export async function updateTableStatus(
  req: Request,
  res: Response,
): Promise<void> {
  const tableId = String(req.params.id ?? "");
  const status = req.body?.status as TableStatus | undefined;
  const guestCountRaw = req.body?.guestCount;

  if (!TABLE_STATUSES.includes(status as TableStatus)) {
    throw new HttpError(400, "Estado de mesa inválido");
  }

  const table = await Table.findById(tableId);
  if (!table) {
    throw new HttpError(404, "Mesa no encontrada");
  }

  const prevStatus = table.status;

  /** Repetir el estado actual no cambia nada: evita duplicar cobros con un doble pulso. */
  if (prevStatus === status) {
    res.json({ ok: true, message: "La mesa ya estaba en ese estado" });
    return;
  }

  if (!TABLE_TRANSITIONS[prevStatus].includes(status as TableStatus)) {
    throw new HttpError(
      409,
      `No se puede pasar la mesa de «${prevStatus}» a «${String(status)}»`,
    );
  }

  if (
    guestCountRaw !== undefined &&
    (!Number.isInteger(guestCountRaw) || guestCountRaw < 0 || guestCountRaw > 20)
  ) {
    throw new HttpError(400, "El número de comensales debe estar entre 0 y 20");
  }

  const reservation =
    status === "reservada" ? parseReservation(req.body?.reservation) : null;

  if (prevStatus === "cuenta" && status === "limpiando") {
    await registerTablePayment(table, req.staff?.id);
  }

  table.status = status as TableStatus;

  if ((OCCUPIED_STATUSES as readonly string[]).includes(status as string)) {
    ensureTableSession(table);
  }

  if (typeof guestCountRaw === "number") {
    table.guestCount = guestCountRaw;
  } else if (status === "libre" || status === "limpiando") {
    table.guestCount = 0;
  }

  table.set("reservation", reservation);

  if (status === "limpiando") {
    table.set("helpRequestedAt", null);
    table.set("billRequestedAt", null);
  }

  if (status === "libre") {
    table.set("helpRequestedAt", null);
    table.set("billRequestedAt", null);
    table.set("currentSessionId", null);
  }

  table.statusChangedAt = new Date();

  await table.save();

  const tableKey = String(table._id);
  emitTo([...FLOOR_ROOMS, tableRoom(tableKey)], SOCKET_EVENTS.TABLE_STATUS, {
    tableId: tableKey,
    status: table.status,
  });
  if (prevStatus === "cuenta" && status === "limpiando") {
    emitTo(orderRooms(tableKey), SOCKET_EVENTS.ORDER_STATUS, {
      orderId: "",
      tableId: tableKey,
      status: "pagado",
    });
  }
  emitTo([SOCKET_ROOMS.backoffice], SOCKET_EVENTS.STATS_UPDATED, { ok: true });

  res.json({ ok: true, message: "Estado de mesa actualizado" });
}

/**
 * Pasa todas las mesas en `limpiando` a `libre`.
 */
export async function releaseCleaningTables(
  _req: Request,
  res: Response,
): Promise<void> {
  const now = new Date();
  const result = await Table.updateMany(
    { status: "limpiando" },
    {
      $set: {
        status: "libre",
        guestCount: 0,
        statusChangedAt: now,
      },
      $unset: {
        reservation: 1,
        helpRequestedAt: 1,
        billRequestedAt: 1,
        currentSessionId: 1,
      },
    },
  );

  emitTo(FLOOR_ROOMS, SOCKET_EVENTS.TABLES_RELEASED, { ok: true });

  res.json({
    ok: true,
    message: "Mesas en limpieza liberadas",
    modifiedCount: result.modifiedCount,
  });
}
