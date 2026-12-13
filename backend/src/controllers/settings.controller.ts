import type { Request, Response } from "express";
import { getOrCreateSettings } from "../models/Settings.js";
import { HttpError } from "../utils/httpError.js";
import { SOCKET_EVENTS, SOCKET_ROOMS } from "../sockets/events.js";
import { emitTo } from "../sockets/io.js";

/**
 * Devuelve los ajustes generales del restaurante.
 */
export async function getSettings(_req: Request, res: Response): Promise<void> {
  const settings = await getOrCreateSettings();
  res.json({
    restaurantName: settings.restaurantName,
    use12HourClock: settings.use12HourClock,
  });
}

/**
 * Devuelve los ajustes que necesitan todas las pantallas, incluidas las
 * públicas (login y carta de mesa). No requiere autenticación.
 */
export async function getPublicSettings(
  _req: Request,
  res: Response,
): Promise<void> {
  const settings = await getOrCreateSettings();
  res.json({ use12HourClock: settings.use12HourClock });
}

/**
 * Actualiza los ajustes generales. Cada campo es opcional, pero debe llegar
 * al menos uno.
 *
 * @throws HttpError 400 si no hay campos o alguno es inválido.
 */
export async function patchSettings(req: Request, res: Response): Promise<void> {
  const { restaurantName: rawName, use12HourClock: rawClock } = req.body ?? {};
  if (rawName === undefined && rawClock === undefined) {
    throw new HttpError(400, "No hay ajustes que actualizar");
  }

  const settings = await getOrCreateSettings();

  if (rawName !== undefined) {
    if (typeof rawName !== "string") {
      throw new HttpError(400, "El nombre del restaurante es obligatorio");
    }
    const restaurantName = rawName.trim();
    if (!restaurantName) {
      throw new HttpError(400, "El nombre del restaurante no puede estar vacío");
    }
    if (restaurantName.length > 60) {
      throw new HttpError(400, "El nombre no puede superar 60 caracteres");
    }
    settings.restaurantName = restaurantName;
  }

  if (rawClock !== undefined) {
    if (typeof rawClock !== "boolean") {
      throw new HttpError(400, "El formato de hora no es válido");
    }
    settings.use12HourClock = rawClock;
  }

  await settings.save();

  emitTo(
    [
      SOCKET_ROOMS.backoffice,
      SOCKET_ROOMS.reception,
      SOCKET_ROOMS.waiter,
      SOCKET_ROOMS.kitchen,
      SOCKET_ROOMS.menu,
    ],
    SOCKET_EVENTS.SETTINGS_UPDATED,
    { ok: true },
  );
  res.json({
    restaurantName: settings.restaurantName,
    use12HourClock: settings.use12HourClock,
  });
}
