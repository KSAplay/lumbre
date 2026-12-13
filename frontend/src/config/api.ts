/**
 * Origen de la API y de Socket.io.
 *
 * En desarrollo apunta al backend en el puerto 3000 del mismo host (localhost
 * o la IP de la red local que muestra Vite con `--host`). En producción el
 * backend sirve también el frontend, así que la API comparte origen con la página.
 */
export const API_ORIGIN = import.meta.env.DEV
  ? `http://${window.location.hostname}:3000`
  : window.location.origin;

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

/** Clave del token de staff en el sessionStorage. */
const TOKEN_KEY = "lumbre_staff_token";
/** Clave del perfil de staff en el sessionStorage. */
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
 * Cierra la sesión local y vuelve al login cuando el servidor rechaza el token
 * (sesión caducada, empleado desactivado). No actúa sobre el propio login ni
 * sin sesión guardada, para no interferir con la carta del cliente.
 *
 * @param path - Ruta de la API que ha respondido 401.
 */
function expireSessionOnUnauthorized(path: string): void {
  if (path.startsWith("/auth/") || !getStaffToken()) return;
  clearStaffToken();
  window.location.replace("/login");
}

/** Error de una respuesta HTTP no satisfactoria; conserva el código de estado. */
export class ApiError extends Error {
  /** Código de estado HTTP de la respuesta. */
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/**
 * Lanza la petición y convierte la respuesta en JSON o en {@link ApiError}.
 *
 * Usa el `message` del cuerpo de error si el backend lo envía. Un 401 cierra
 * la sesión local del personal.
 *
 * @param path - Ruta de la API.
 * @param init - Opciones de la petición, con las cabeceras ya preparadas.
 * @returns Cuerpo de la respuesta en formato JSON.
 * @throws ApiError si la respuesta no es OK.
 */
async function sendRequest<T>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, init);

  if (!response.ok) {
    let message = `Error HTTP ${response.status}`;
    try {
      const body = (await response.json()) as { message?: string };
      if (body.message) message = body.message;
    } catch {
      /* Ignora el error si no se puede parsear el cuerpo de la respuesta. */
    }
    if (response.status === 401) expireSessionOnUnauthorized(path);
    throw new ApiError(message, response.status);
  }

  return response.json() as Promise<T>;
}

/**
 * Realiza una petición HTTP a la API y devuelve el resultado en formato JSON.
 * @param path - Ruta de la API.
 * @param init - Opciones de la petición.
 * @returns Respuesta de la API en formato JSON.
 * @throws ApiError si la respuesta no es OK.
 */
export async function apiRequest<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  return sendRequest<T>(path, {
    ...init,
    headers: apiHeaders(init?.headers),
  });
}

/**
 * Envía un formulario multipart a la API y devuelve el resultado en formato JSON.
 * No fija `Content-Type`: el navegador añade el boundary.
 * @param path - Ruta de la API.
 * @param form - FormData a enviar.
 * @param init - Opciones de la petición; el método por defecto es POST.
 * @returns Respuesta de la API en formato JSON.
 * @throws ApiError si la respuesta no es OK.
 */
export async function apiFormRequest<T>(
  path: string,
  form: FormData,
  init?: Omit<RequestInit, "body">,
): Promise<T> {
  const headers = apiHeaders(init?.headers);
  headers.delete("Content-Type");

  return sendRequest<T>(path, {
    method: "POST",
    ...init,
    headers,
    body: form,
  });
}
