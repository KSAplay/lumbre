import { apiRequest } from "../config/api";
import type { PublicSettings, RestaurantSettings } from "../types/admin";

/**
 * Lee los ajustes generales del restaurante.
 *
 * @throws Error si falla la red.
 */
export async function getSettings(): Promise<RestaurantSettings> {
  return apiRequest<RestaurantSettings>("/settings");
}

/**
 * Lee los ajustes visibles para cualquier pantalla, con o sin sesión.
 *
 * @throws Error si falla la red.
 */
export async function getPublicSettings(): Promise<PublicSettings> {
  return apiRequest<PublicSettings>("/settings/publico");
}

/**
 * Actualiza los ajustes generales; solo se envían los campos indicados.
 *
 * @param patch - Campos a modificar.
 * @returns Ajustes completos tras guardar.
 * @throws Error si algún valor es inválido o falla la red.
 */
export async function updateSettings(
  patch: Partial<RestaurantSettings>,
): Promise<RestaurantSettings> {
  return apiRequest<RestaurantSettings>("/settings", {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}
