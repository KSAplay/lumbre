import type { Request, Response } from "express";
import mongoose from "mongoose";
import { getOrCreateSettings } from "../models/Settings.js";
import { Shift, type ShiftDocument } from "../models/Shift.js";
import { Staff } from "../models/Staff.js";
import { Table } from "../models/Table.js";
import { HttpError } from "../utils/httpError.js";
import {
  assertLoginAllowed,
  clearLoginAttempts,
  registerFailedLogin,
} from "../utils/loginAttempts.js";
import { verifyPin } from "../utils/password.js";
import { computeSalesSummary, currentShiftStart } from "../utils/salesStats.js";
import { requireFourDigitPin } from "../utils/staffPin.js";
import { SOCKET_EVENTS, SOCKET_ROOMS } from "../sockets/events.js";
import { emitTo } from "../sockets/io.js";

/** Número de productos que se muestran como «Top ventas» en el listado. */
const TOP_PRODUCTS_IN_LIST = 3;

function mapShift(
  doc: ShiftDocument,
  withAllProducts: boolean,
  restaurantName: string,
) {
  return {
    id: String(doc._id),
    restaurantName,
    startedAt: doc.startedAt.toISOString(),
    endedAt: doc.endedAt.toISOString(),
    closedByName: doc.closedByName,
    totalRevenue: doc.totalRevenue,
    tablesPaid: doc.tablesPaid,
    guestsServed: doc.guestsServed ?? 0,
    averageTicket: doc.averageTicket,
    products: (withAllProducts
      ? doc.products
      : doc.products.slice(0, TOP_PRODUCTS_IN_LIST)
    ).map((p) => ({
      dishCode: p.dishCode,
      name: p.name,
      quantity: p.quantity,
      revenue: p.revenue,
    })),
  };
}

/**
 * Busca al empleado cuyo PIN autoriza el cierre del día.
 *
 * Son válidos el PIN del recepcionista de la sesión y el de cualquier
 * administrador activo, para cuando el recepcionista no está disponible.
 *
 * @param pin - PIN de 4 dígitos en claro.
 * @param receptionId - Empleado de recepción que hace la petición.
 * @returns Empleado que coincide con el PIN, o `null` si ninguno lo hace.
 */
async function findClosureAuthorizer(pin: string, receptionId: string) {
  const candidates = await Staff.find({
    active: true,
    $or: [{ _id: receptionId }, { role: "backoffice" }],
  }).select("+pinHash name");

  for (const candidate of candidates) {
    if (!candidate.pinHash) continue;
    if (await verifyPin(pin, candidate.pinHash)) return candidate;
  }
  return null;
}

/**
 * Cierra el día en curso y guarda el snapshot de recaudación y productos.
 *
 * Lo ejecuta recepción desde «Finalizar Día». Exige que todas las mesas estén
 * libres y confirmar con el PIN del recepcionista o de un administrador activo.
 * Los PIN incorrectos comparten el límite de intentos del login. El cierre queda
 * a nombre de quien aportó el PIN.
 *
 * Body: `{ pin: string }`
 *
 * @throws HttpError 400 si el PIN no tiene 4 dígitos.
 * @throws HttpError 403 si el PIN no corresponde al recepcionista ni a un administrador.
 * @throws HttpError 409 si queda alguna mesa que no esté libre.
 * @throws HttpError 429 si la dirección está bloqueada por demasiados intentos.
 */
export async function closeShift(req: Request, res: Response): Promise<void> {
  const receptionId = req.staff?.id;
  if (!receptionId) {
    throw new HttpError(401, "No autorizado");
  }

  const pendingTables = await Table.countDocuments({
    status: { $ne: "libre" },
  });
  if (pendingTables > 0) {
    throw new HttpError(
      409,
      pendingTables === 1
        ? "No se puede finalizar el día: queda 1 mesa sin liberar."
        : `No se puede finalizar el día: quedan ${pendingTables} mesas sin liberar.`,
    );
  }

  const clientKey = req.ip ?? "desconocida";
  assertLoginAllowed(clientKey);
  const pin = requireFourDigitPin(req.body?.pin);

  const staff = await findClosureAuthorizer(pin, receptionId);
  if (!staff) {
    registerFailedLogin(clientKey);
    throw new HttpError(403, "PIN incorrecto");
  }
  clearLoginAttempts(clientKey);

  const endedAt = new Date();
  const startedAt = await currentShiftStart(endedAt);
  const summary = await computeSalesSummary(startedAt, endedAt);
  const settings = await getOrCreateSettings();

  const shift = await Shift.create({
    startedAt,
    endedAt,
    closedBy: staff._id,
    closedByName: staff.name,
    totalRevenue: summary.totalRevenue,
    tablesPaid: summary.tablesPaid,
    guestsServed: summary.guestsServed,
    averageTicket: summary.averageTicket,
    products: summary.products,
  });

  emitTo([SOCKET_ROOMS.backoffice], SOCKET_EVENTS.SHIFT_CLOSED, {
    shiftId: String(shift._id),
  });
  emitTo([SOCKET_ROOMS.backoffice], SOCKET_EVENTS.STATS_UPDATED, { ok: true });

  res.status(201).json({
    ok: true,
    message: "Día cerrado",
    shift: mapShift(
      shift.toObject() as ShiftDocument,
      true,
      settings.restaurantName,
    ),
  });
}

/**
 * Historial de cierres de turno, del más reciente al más antiguo.
 */
export async function listShifts(_req: Request, res: Response): Promise<void> {
  const [shifts, settings] = await Promise.all([
    Shift.find().sort({ endedAt: -1 }).lean(),
    getOrCreateSettings(),
  ]);
  res.json({
    shifts: shifts.map((s) => mapShift(s, false, settings.restaurantName)),
  });
}

/**
 * Detalle completo de un cierre (todos los productos servidos).
 */
export async function getShift(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id ?? "");
  if (!mongoose.isValidObjectId(id)) {
    throw new HttpError(404, "Turno no encontrado");
  }
  const [shift, settings] = await Promise.all([
    Shift.findById(id).lean(),
    getOrCreateSettings(),
  ]);
  if (!shift) {
    throw new HttpError(404, "Turno no encontrado");
  }
  res.json({ shift: mapShift(shift, true, settings.restaurantName) });
}
