import fs from "node:fs/promises";
import type { Request, Response } from "express";
import mongoose from "mongoose";
import {
  STAFF_ROLES,
  Staff,
  type StaffRole,
} from "../models/Staff.js";
import { Shift } from "../models/Shift.js";
import { TablePayment } from "../models/TablePayment.js";
import { removeUploadedFile } from "../middleware/upload.middleware.js";
import { HttpError } from "../utils/httpError.js";
import { hashPin } from "../utils/password.js";
import {
  applyKitchenPin,
  assertPinAvailable,
  requireFourDigitPin,
  resolveKitchenPinHash,
} from "../utils/staffPin.js";
import { SOCKET_EVENTS, SOCKET_ROOMS } from "../sockets/events.js";
import { emitTo } from "../sockets/io.js";

function mapStaff(doc: {
  _id: mongoose.Types.ObjectId;
  name: string;
  role: StaffRole;
  phone: string;
  imageUrl?: string | null;
  active?: boolean;
  createdAt?: Date;
}) {
  return {
    id: String(doc._id),
    name: doc.name,
    role: doc.role,
    phone: doc.phone,
    ...(doc.imageUrl ? { imageUrl: doc.imageUrl } : {}),
    active: doc.active !== false,
    createdAt: (doc.createdAt ?? new Date()).toISOString(),
  };
}

function parseRole(value: unknown): StaffRole {
  if (typeof value !== "string" || !STAFF_ROLES.includes(value as StaffRole)) {
    throw new HttpError(400, "Rol no válido");
  }
  return value as StaffRole;
}

function parseName(value: unknown): string {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name) throw new HttpError(400, "El nombre es obligatorio");
  return name;
}

/**
 * Exige el hash compartido de cocina.
 *
 * @returns Hash listo para copiar a un cocinero.
 * @throws HttpError 400 si el PIN de cocina aún no está en Ajustes ni en otro cocinero.
 */
async function requireKitchenPinHash(): Promise<string> {
  const pinHash = await resolveKitchenPinHash();
  if (!pinHash) {
    throw new HttpError(
      400,
      "Configura el PIN de cocina en Ajustes antes de dar de alta un cocinero",
    );
  }
  return pinHash;
}

function parsePhone(value: unknown): string {
  const digits = typeof value === "string" ? value.replace(/\D/g, "") : "";
  if (!/^[67]\d{8}$/.test(digits)) {
    throw new HttpError(
      400,
      "El teléfono debe tener 9 dígitos y empezar por 6 o 7",
    );
  }
  return digits;
}

/**
 * Asegura que haya al menos otro administrador activo.
 * @param excludeId ID del administrador a excluir.
 * @throws HttpError 409 si no hay otro administrador activo.
 */
async function ensureAnotherAdmin(excludeId: string): Promise<void> {
  const others = await Staff.countDocuments({
    role: "backoffice",
    active: true,
    _id: { $ne: excludeId },
  });
  if (others === 0) {
    throw new HttpError(
      409,
      "No se puede quitar el acceso al último administrador",
    );
  }
}

/**
 * Lista el personal registrado (sin exponer el hash del PIN).
 */
export async function listStaff(_req: Request, res: Response): Promise<void> {
  const staff = await Staff.find().sort({ role: 1, name: 1 }).lean();
  res.json({ staff: staff.map(mapStaff) });
}

/**
 * Crea un empleado. Cocina copia el PIN compartido ya guardado en Ajustes.
 */
export async function createStaff(req: Request, res: Response): Promise<void> {
  const name = parseName(req.body?.name);
  const role = parseRole(req.body?.role);
  const phone = parsePhone(req.body?.phone);
  const pinRaw =
    typeof req.body?.pin === "string" ? req.body.pin.trim() : "";

  let pinHash: string;
  if (role === "cocina") {
    pinHash = await requireKitchenPinHash();
  } else {
    const pin = requireFourDigitPin(pinRaw);
    await assertPinAvailable(pin, role);
    pinHash = await hashPin(pin);
  }

  const staff = await Staff.create({
    name,
    role,
    phone,
    pinHash,
    active: true,
  });

  emitTo([SOCKET_ROOMS.backoffice], SOCKET_EVENTS.STAFF_UPDATED, { ok: true });
  res.status(201).json({ staff: mapStaff(staff) });
}

/**
 * Actualiza nombre, teléfono, rol, PIN u activo.
 * El PIN de cocina no se cambia aquí: se copia el hash compartido.
 */
export async function patchStaff(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id ?? "");
  if (!mongoose.isValidObjectId(id)) {
    throw new HttpError(404, "Empleado no encontrado");
  }

  const staff = await Staff.findById(id).select("+pinHash");
  if (!staff) {
    throw new HttpError(404, "Empleado no encontrado");
  }

  if (typeof req.body?.name === "string") {
    staff.name = parseName(req.body.name);
  }

  if (req.body?.phone !== undefined) {
    staff.phone = parsePhone(req.body.phone);
  }

  const nextRole =
    req.body?.role !== undefined ? parseRole(req.body.role) : staff.role;
  const roleChanged = nextRole !== staff.role;

  const nextActive =
    typeof req.body?.active === "boolean"
      ? req.body.active
      : staff.active !== false;

  /** Solo un administrador activo que deja de serlo puede dejar el sistema sin acceso al backoffice. */
  const losesAdminAccess =
    staff.role === "backoffice" &&
    staff.active !== false &&
    (nextRole !== "backoffice" || !nextActive);
  if (losesAdminAccess) {
    await ensureAnotherAdmin(id);
  }
  staff.active = nextActive;

  const pinRaw =
    typeof req.body?.pin === "string" ? req.body.pin.trim() : "";

  if (nextRole === "cocina") {
    if (roleChanged || !staff.pinHash) {
      staff.pinHash = await requireKitchenPinHash();
    }
    staff.role = "cocina";
  } else {
    if (pinRaw) {
      const pin = requireFourDigitPin(pinRaw);
      await assertPinAvailable(pin, nextRole, id);
      staff.pinHash = await hashPin(pin);
    } else if (roleChanged && staff.role === "cocina") {
      throw new HttpError(
        400,
        "Al salir de cocina hay que asignar un PIN individual",
      );
    }
    staff.role = nextRole;
  }

  await staff.save();
  emitTo([SOCKET_ROOMS.backoffice], SOCKET_EVENTS.STAFF_UPDATED, { ok: true });
  res.json({ staff: mapStaff(staff) });
}

/**
 * Elimina definitivamente a un empleado sin actividad registrada.
 *
 * Un empleado que ya ha cerrado un día o cobrado una mesa queda referenciado en
 * el historial, así que solo puede desactivarse. Tampoco se admite que un
 * administrador se elimine a sí mismo ni que desaparezca el último administrador
 * activo. Al borrarlo se elimina también su foto y su PIN vuelve a quedar libre.
 *
 * @throws HttpError 404 si el empleado no existe.
 * @throws HttpError 409 si es el propio usuario, el último administrador activo
 * o tiene actividad registrada.
 */
export async function deleteStaff(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id ?? "");
  if (!mongoose.isValidObjectId(id)) {
    throw new HttpError(404, "Empleado no encontrado");
  }

  const staff = await Staff.findById(id);
  if (!staff) {
    throw new HttpError(404, "Empleado no encontrado");
  }

  if (req.staff?.id === id) {
    throw new HttpError(409, "No puedes eliminar tu propio usuario");
  }

  if (staff.role === "backoffice" && staff.active !== false) {
    await ensureAnotherAdmin(id);
  }

  const [closedShift, registeredPayment] = await Promise.all([
    Shift.exists({ closedBy: staff._id }),
    TablePayment.exists({ paidBy: staff._id }),
  ]);
  if (closedShift || registeredPayment) {
    throw new HttpError(
      409,
      "Tiene actividad registrada (cierres o cobros). Desactívalo para conservar el historial.",
    );
  }

  await staff.deleteOne();
  await removeUploadedFile(staff.imageUrl);

  emitTo([SOCKET_ROOMS.backoffice], SOCKET_EVENTS.STAFF_UPDATED, { ok: true });
  res.json({ ok: true, message: "Empleado eliminado" });
}

/**
 * Cambia el PIN compartido de todos los cocineros.
 */
export async function setKitchenPin(req: Request, res: Response): Promise<void> {
  const pin = requireFourDigitPin(req.body?.pin);
  await assertPinAvailable(pin, "cocina");
  await applyKitchenPin(pin);
  emitTo([SOCKET_ROOMS.backoffice], SOCKET_EVENTS.STAFF_UPDATED, { ok: true });
  res.json({ ok: true, message: "PIN de cocina actualizado" });
}

/**
 * Sube o sustituye la foto del empleado.
 */
export async function uploadStaffPhoto(
  req: Request,
  res: Response,
): Promise<void> {
  const id = String(req.params.id ?? "");
  if (!mongoose.isValidObjectId(id)) {
    throw new HttpError(404, "Empleado no encontrado");
  }
  if (!req.file) {
    throw new HttpError(400, "Selecciona una imagen");
  }

  const staff = await Staff.findById(id);
  if (!staff) {
    await fs.unlink(req.file.path).catch(() => undefined);
    throw new HttpError(404, "Empleado no encontrado");
  }

  const imageUrl = `/uploads/staff/${req.file.filename}`;
  const previous = staff.imageUrl;
  staff.imageUrl = imageUrl;

  try {
    await staff.save();
  } catch (err) {
    await fs.unlink(req.file.path).catch(() => undefined);
    throw err;
  }

  await removeUploadedFile(previous);
  emitTo([SOCKET_ROOMS.backoffice], SOCKET_EVENTS.STAFF_UPDATED, { ok: true });
  res.json({ ok: true, imageUrl });
}
