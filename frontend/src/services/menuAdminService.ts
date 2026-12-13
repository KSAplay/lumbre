import { apiFormRequest, apiRequest } from "../config/api";
import type { CategoryColor } from "../constants/categoryColors";
import type { AdminCategory } from "../types/admin";
import type { Dish } from "../types/menu";

export type DishPayload = {
  name: string;
  price: number;
  /** Slug de la categoría; vacío para dejar el plato sin categoría. */
  category: string;
  isAvailable?: boolean;
};

/**
 * Lista todas las categorías (activas e inactivas) para el backoffice.
 *
 * @throws Error si falla la red.
 */
export async function listAdminCategories(): Promise<AdminCategory[]> {
  const data = await apiRequest<{ categories: AdminCategory[] }>(
    "/menu/categorias",
  );
  return data.categories;
}

/**
 * Crea una categoría de carta.
 *
 * @throws Error si el nombre choca o falla la red.
 */
export async function createCategory(
  name: string,
  color: CategoryColor,
): Promise<AdminCategory> {
  const data = await apiRequest<{ category: AdminCategory }>(
    "/menu/categorias",
    {
      method: "POST",
      body: JSON.stringify({ name, color }),
    },
  );
  return data.category;
}

/**
 * Actualiza nombre, color, orden o visibilidad de una categoría.
 *
 * @throws Error si no existe o falla la red.
 */
export async function updateCategory(
  slug: string,
  payload: Partial<
    Pick<AdminCategory, "label" | "color" | "sortOrder" | "active">
  >,
): Promise<AdminCategory> {
  const body: {
    name?: string;
    color?: CategoryColor;
    sortOrder?: number;
    active?: boolean;
  } = {};
  if (payload.label !== undefined) body.name = payload.label;
  if (payload.color !== undefined) body.color = payload.color;
  if (payload.sortOrder !== undefined) body.sortOrder = payload.sortOrder;
  if (payload.active !== undefined) body.active = payload.active;
  const data = await apiRequest<{ category: AdminCategory }>(
    `/menu/categorias/${slug}`,
    {
      method: "PATCH",
      body: JSON.stringify(body),
    },
  );
  return data.category;
}

/**
 * Elimina una categoría que no tiene platos.
 *
 * @throws Error si aún tiene platos, no existe o falla la red.
 */
export async function deleteCategory(slug: string): Promise<void> {
  await apiRequest<{ ok: boolean }>(`/menu/categorias/${slug}`, {
    method: "DELETE",
  });
}

/**
 * Elimina un plato de la carta junto con su foto.
 *
 * @throws Error si no existe o falla la red.
 */
export async function deleteDish(code: number): Promise<void> {
  await apiRequest<{ ok: boolean }>(`/menu/platos/${code}`, {
    method: "DELETE",
  });
}

/**
 * Crea un plato en la carta.
 *
 * @throws Error si el body es inválido o falla la red.
 */
export async function createDish(payload: DishPayload): Promise<Dish> {
  const data = await apiRequest<{ dish: Dish }>("/menu/platos", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return data.dish;
}

/**
 * Actualiza ficha o disponibilidad de un plato.
 *
 * @throws Error si no existe o falla la red.
 */
export async function updateDish(
  code: number,
  payload: Partial<DishPayload>,
): Promise<Dish> {
  const data = await apiRequest<{ dish: Dish }>(`/menu/platos/${code}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  return data.dish;
}

/**
 * Sube o sustituye la foto de un plato.
 *
 * @returns Ruta pública de la imagen.
 * @throws Error si el archivo no es válido o falla la red.
 */
export async function uploadDishImage(
  code: number,
  file: File,
): Promise<string> {
  const form = new FormData();
  form.append("image", file);
  const data = await apiFormRequest<{ imageUrl: string }>(
    `/menu/platos/${code}/imagen`,
    form,
  );
  return data.imageUrl;
}
