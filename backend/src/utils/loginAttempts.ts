import { HttpError } from "./httpError.js";

/** Fallos de PIN seguidos que bloquean el acceso desde una misma dirección. */
export const MAX_LOGIN_FAILURES = 10;

/** Duración del bloqueo tras agotar los intentos (15 min). */
export const LOGIN_LOCK_MS = 15 * 60_000;

type AttemptRecord = {
  failures: number;
  lockedUntil: number;
};

/** Intentos por dirección. Vive en memoria: se reinicia al arrancar el servidor. */
const attempts = new Map<string, AttemptRecord>();

/**
 * Rechaza el intento de login si la dirección está bloqueada.
 *
 * Un bloqueo caducado se olvida y la dirección vuelve a tener todos sus intentos.
 *
 * @param key - Dirección IP de la petición.
 * @throws HttpError 429 si la dirección ha agotado sus intentos y el bloqueo sigue activo.
 */
export function assertLoginAllowed(key: string): void {
  const record = attempts.get(key);
  if (!record || record.lockedUntil === 0) return;

  if (record.lockedUntil > Date.now()) {
    throw new HttpError(
      429,
      "Demasiados intentos fallidos. Comunícate con el administrador.",
    );
  }
  attempts.delete(key);
}

/**
 * Anota un PIN incorrecto y activa el bloqueo al llegar a {@link MAX_LOGIN_FAILURES}.
 *
 * @param key - Dirección IP de la petición.
 */
export function registerFailedLogin(key: string): void {
  const record = attempts.get(key) ?? { failures: 0, lockedUntil: 0 };
  record.failures += 1;
  if (record.failures >= MAX_LOGIN_FAILURES) {
    record.lockedUntil = Date.now() + LOGIN_LOCK_MS;
  }
  attempts.set(key, record);
}

/**
 * Olvida los fallos de una dirección tras un acceso correcto.
 *
 * @param key - Dirección IP de la petición.
 */
export function clearLoginAttempts(key: string): void {
  attempts.delete(key);
}
