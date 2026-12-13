import { readKitchenPinHash, saveKitchenPinHash } from "../models/Settings.js";
import { Staff, type StaffRole } from "../models/Staff.js";
import { HttpError } from "./httpError.js";
import { hashPin, verifyPin } from "./password.js";

/**
 * Comprueba que el PIN no choque con el de otro empleado, esté activo o no.
 * El PIN de un empleado desactivado sigue reservado, de modo que reactivarlo
 * nunca produce dos PIN iguales. Los de cocina pueden compartir PIN entre sí.
 *
 * @param pin - PIN de 4 dígitos en claro.
 * @param role - Rol del empleado que va a usar el PIN.
 * @param excludeId - Empleado que se está editando (se ignora en la comparación).
 * @throws HttpError 409 si el PIN ya pertenece a otro rol o a un no-cocinero.
 */
export async function assertPinAvailable(
  pin: string,
  role: StaffRole,
  excludeId?: string,
): Promise<void> {
  const staffList = await Staff.find().select("+pinHash role");

  for (const staff of staffList) {
    if (excludeId && String(staff._id) === excludeId) continue;
    if (!staff.pinHash) continue;
    const matches = await verifyPin(pin, staff.pinHash);
    if (!matches) continue;
    if (role === "cocina" && staff.role === "cocina") continue;
    throw new HttpError(409, "Ese PIN ya está en uso por otro empleado");
  }
}

/**
 * Hash del PIN de cocina: el de ajustes o, si aún no está, el de un cocinero.
 *
 * @returns Hash compartido, o `null` si no hay ninguno.
 */
export async function resolveKitchenPinHash(): Promise<string | null> {
  const stored = await readKitchenPinHash();
  if (stored) return stored;
  const cook = await Staff.findOne({ role: "cocina" })
    .sort({ active: -1 })
    .select("+pinHash");
  return cook?.pinHash ?? null;
}

/**
 * Recalcula el hash, lo guarda en ajustes y lo aplica a todos los cocineros.
 *
 * @param pin - PIN compartido de 4 dígitos.
 * @returns Hash resultante.
 */
export async function applyKitchenPin(pin: string): Promise<string> {
  const pinHash = await hashPin(pin);
  await saveKitchenPinHash(pinHash);
  await Staff.updateMany({ role: "cocina" }, { $set: { pinHash } });
  return pinHash;
}

/**
 * Valida que el PIN tenga exactamente 4 dígitos.
 *
 * @throws HttpError 400 si el formato no es válido.
 */
export function requireFourDigitPin(pin: unknown): string {
  const value = typeof pin === "string" ? pin.trim() : "";
  if (!/^\d{4}$/.test(value)) {
    throw new HttpError(400, "El PIN debe tener 4 dígitos");
  }
  return value;
}
