/**
 * Base de la API Express.
 * El host es el de la página (localhost o la IP que muestra Vite con `--host`)
 * y el puerto es el del backend.
 */
const HOST =
  typeof window !== "undefined" ? window.location.hostname : "localhost";
const PORT = 3000;

/** Origen de la API. */
export const API_ORIGIN = `http://${HOST}:${PORT}`;

/** Base de la API. */
export const API_BASE = `${API_ORIGIN}/api`;

/**
 * Convierte una ruta de archivo del backend (`/uploads/...`) en URL absoluta.
 *
 * @param path - Ruta relativa guardada en BBDD; las URLs absolutas se devuelven tal cual.
 * @returns URL lista para `<img src>`, o cadena vacía si no hay ruta.
 */
export function mediaUrl(path: string | null | undefined): string {
  if (!path) return "";
  if (/^https?:\/\//i.test(path)) return path;
  return `${API_ORIGIN}${path.startsWith("/") ? path : `/${path}`}`;
}

/** Clave del token de staff en el localStorage. */
const TOKEN_KEY = "lumbre_staff_token";
/** Clave del perfil de staff en el localStorage. */
const STAFF_PROFILE_KEY = "lumbre_staff_profile";

/** Perfil de staff. */
export type StaffSessionProfile = {
  /** ID del empleado. */
  id: string;
  /** Nombre del empleado. */
  name: string;
  /** Rol del empleado. */
  role: string;
  /** URL de la imagen del empleado. */
  imageUrl?: string;
};

/**
 * Guarda el JWT de staff tras el login.
 * @param token - JWT de staff.
 */
export function setStaffToken(token: string): void {
  sessionStorage.setItem(TOKEN_KEY, token);
}

/**
 * Guarda el perfil del empleado autenticado (nombre, rol, URL de la imagen).
 * @param profile - Perfil del empleado autenticado.
 */
export function setStaffSession(profile: StaffSessionProfile): void {
  sessionStorage.setItem(STAFF_PROFILE_KEY, JSON.stringify(profile));
}

/**
 * Obtiene el perfil del empleado autenticado (nombre, rol, URL de la imagen).
 * @returns Perfil del empleado autenticado o null si no hay sesión.
 */
export function getStaffSession(): StaffSessionProfile | null {
  const raw = sessionStorage.getItem(STAFF_PROFILE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StaffSessionProfile;
  } catch {
    return null;
  }
}

/**
 * Elimina el JWT y el perfil (bloqueo / cierre de sesión / fin de turno).
 */
export function clearStaffToken(): void {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(STAFF_PROFILE_KEY);
}

/**
 * Obtiene el JWT actual, si existe.
 * @returns JWT actual o null si no hay sesión.
 */
export function getStaffToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

/**
 * Cabeceras JSON; añade Bearer si hay sesión staff.
 */
export function apiHeaders(init?: HeadersInit): Headers {
  const headers = new Headers(init);
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const token = getStaffToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  return headers;
}

/**
 * Realiza una petición HTTP a la API y devuelve el resultado en formato JSON.
 * @param path - Ruta de la API.
 * @param init - Opciones de la petición.
 * @returns Respuesta de la API en formato JSON.
 * @throws Error si la respuesta no es OK.
 */
export async function apiRequest<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: apiHeaders(init?.headers),
  });

  if (!response.ok) {
    let message = `Error HTTP ${response.status}`;
    try {
      const body = (await response.json()) as { message?: string };
      if (body.message) message = body.message;
    } catch {
      /* Ignora el error si no se puede parsear el cuerpo de la respuesta. */
    }
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}

/**
 * Realiza una petición HTTP a la API y devuelve el resultado en formato JSON.
 * No fija `Content-Type`: el navegador añade el boundary.
 * @param path - Ruta de la API.
 * @param form - FormData a enviar.
 * @param init - Opciones de la petición.
 * @returns Respuesta de la API en formato JSON.
 * @throws Error si la respuesta no es ok.
 */
export async function apiFormRequest<T>(
  path: string,
  form: FormData,
  init?: Omit<RequestInit, "body">,
): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.delete("Content-Type");
  const token = getStaffToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    ...init,
    headers,
    body: form,
  });

  if (!response.ok) {
    let message = `Error HTTP ${response.status}`;
    try {
      const body = (await response.json()) as { message?: string };
      if (body.message) message = body.message;
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}
