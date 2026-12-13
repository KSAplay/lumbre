import type { TableShape, ZoneId } from "../types/table";

/** Zonas del plano, en el orden de las pestañas. */
export const ZONE_TABS: { id: ZoneId; label: string }[] = [
  { id: "interior", label: "Interior" },
  { id: "terraza", label: "Terraza" },
];

/** Máximo de comensales por mesa */
export const MAX_TABLE_GUESTS = 20;

/** Máximo en mesas redondas (más grandes crecerían demasiado) */
export const MAX_ROUND_TABLE_GUESTS = 12;

export function maxGuestsForShape(shape: TableShape): number {
  return shape === "circle" ? MAX_ROUND_TABLE_GUESTS : MAX_TABLE_GUESTS;
}

/** Rejilla de snap en modo edición (px) */
export const EDIT_SNAP_PX = 20;

/** Rejilla decorativa en modo normal (px) */
export const VIEW_GRID_PX = 40;

/** Ancho del mapa (px) a partir del cual mesas y sillas se dibujan a tamaño real. */
export const FLOOR_REF_WIDTH_PX = 1000;

/** Alto del mapa (px) a partir del cual mesas y sillas se dibujan a tamaño real. */
export const FLOOR_REF_HEIGHT_PX = 600;

/** Escala mínima de mesas y sillas en mapas pequeños (tablets). */
export const FLOOR_MIN_SCALE = 0.6;
