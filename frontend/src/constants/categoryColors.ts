/**
 * Claves de la paleta de colores de categoría. Copia manual de
 * `CATEGORY_COLORS` en `backend/src/models/Category.ts`; mantén ambas listas
 * iguales.
 */
export const CATEGORY_COLORS = [
  "terracotta",
  "orange",
  "latte",
  "red",
  "pink",
  "purple",
  "blue",
  "teal",
  "green",
  "olive",
  "cacao",
  "slate",
] as const;

export type CategoryColor = (typeof CATEGORY_COLORS)[number];

/**
 * Longitud máxima del nombre de una categoría. Copia manual de
 * `CATEGORY_NAME_MAX_LENGTH` en `backend/src/controllers/menu.controller.ts`.
 */
export const CATEGORY_NAME_MAX_LENGTH = 20;

/** Color que recibe una categoría nueva mientras no se elige otro. */
export const DEFAULT_CATEGORY_COLOR: CategoryColor = "terracotta";

/** Clave reservada para «Sin categoría»; no se puede asignar a una categoría. */
export const NO_CATEGORY_COLOR = "none";

type CategoryColorStyle = {
  label: string;
  /** Clases de la pastilla (fondo suave y texto del color). */
  pill: string;
};

/**
 * Estilos por clave. Las clases se escriben completas para que Tailwind las
 * detecte; los tokens `--color-tag-*` están en `index.css`.
 */
export const CATEGORY_COLOR_STYLES: Record<
  CategoryColor | typeof NO_CATEGORY_COLOR,
  CategoryColorStyle
> = {
  terracotta: {
    label: "Terracota",
    pill: "bg-tag-terracotta-soft text-tag-terracotta",
  },
  orange: {
    label: "Naranja",
    pill: "bg-tag-orange-soft text-tag-orange",
  },
  latte: {
    label: "Latte",
    pill: "bg-tag-latte-soft text-tag-latte",
  },
  red: {
    label: "Rojo",
    pill: "bg-tag-red-soft text-tag-red",
  },
  pink: {
    label: "Rosa",
    pill: "bg-tag-pink-soft text-tag-pink",
  },
  purple: {
    label: "Violeta",
    pill: "bg-tag-purple-soft text-tag-purple",
  },
  blue: {
    label: "Azul",
    pill: "bg-tag-blue-soft text-tag-blue",
  },
  teal: {
    label: "Turquesa",
    pill: "bg-tag-teal-soft text-tag-teal",
  },
  green: {
    label: "Verde",
    pill: "bg-tag-green-soft text-tag-green",
  },
  olive: {
    label: "Oliva",
    pill: "bg-tag-olive-soft text-tag-olive",
  },
  cacao: {
    label: "Cacao",
    pill: "bg-tag-cacao-soft text-tag-cacao",
  },
  slate: {
    label: "Pizarra",
    pill: "bg-tag-slate-soft text-tag-slate",
  },
  [NO_CATEGORY_COLOR]: {
    label: "Sin categoría",
    pill: "bg-tag-none-soft text-tag-none",
  },
};

/**
 * Devuelve el estilo de una clave de color.
 *
 * @returns El estilo de «Sin categoría» (gris) si la clave está vacía o no existe.
 */
export function categoryColorStyle(color: string): CategoryColorStyle {
  return (
    CATEGORY_COLOR_STYLES[color as keyof typeof CATEGORY_COLOR_STYLES] ??
    CATEGORY_COLOR_STYLES[NO_CATEGORY_COLOR]
  );
}
