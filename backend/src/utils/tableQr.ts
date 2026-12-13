import { timingSafeEqual } from "node:crypto";
import type { Request } from "express";
import { generateQrToken, Table } from "../models/Table.js";
import { HttpError } from "./httpError.js";

/** Cabecera HTTP con la que el cliente envía el token del QR de su mesa. */
export const TABLE_TOKEN_HEADER = "x-mesa-token";

/**
 * Comprueba en tiempo constante que el token recibido coincide con el de la mesa.
 *
 * @param expected - Token guardado en la mesa.
 * @param provided - Token enviado por el cliente.
 * @returns `true` solo si ambos son idénticos.
 */
export function isTableTokenValid(
  expected: string | null | undefined,
  provided: unknown,
): boolean {
  if (!expected || typeof provided !== "string" || !provided) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Exige que la petición traiga el token del QR de la mesa.
 *
 * @param table - Mesa a la que accede el cliente.
 * @param req - Petición con la cabecera {@link TABLE_TOKEN_HEADER}.
 * @throws HttpError 403 si falta el token o no corresponde a la mesa.
 */
export function assertTableToken(
  table: { qrToken?: string | null },
  req: Request,
): void {
  if (!isTableTokenValid(table.qrToken, req.header(TABLE_TOKEN_HEADER))) {
    throw new HttpError(403, "Escanea el código QR de tu mesa para continuar");
  }
}

/**
 * Asigna un token a las mesas que aún no lo tienen (bases de datos anteriores al QR con token).
 *
 * @returns Número de mesas actualizadas.
 */
export async function ensureTableQrTokens(): Promise<number> {
  const missing = await Table.find({
    $or: [{ qrToken: { $exists: false } }, { qrToken: null }, { qrToken: "" }],
  })
    .select("_id")
    .lean();

  for (const table of missing) {
    await Table.updateOne(
      { _id: table._id },
      { $set: { qrToken: generateQrToken() } },
    );
  }
  return missing.length;
}
