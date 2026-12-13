import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

/**
 * Claves de la paleta de colores de categoría. Cada clave tiene su pastilla
 * en el frontend (`constants/categoryColors.ts`); mantén ambas listas iguales.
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

/** Color que recibe una categoría cuando no se indica ninguno. */
export const DEFAULT_CATEGORY_COLOR: CategoryColor = "terracotta";

/**
 * Categoría de la carta gestionable desde backoffice.
 */
const categorySchema = new Schema(
  {
    /** Identificador estable para URLs/API (p. ej. `ENTRADAS`, `PRINCIPALES`). */
    slug: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    /** Etiqueta visible (p. ej. "Entradas"). */
    name: { type: String, required: true, trim: true },
    /** Clave de {@link CATEGORY_COLORS} con la que se pinta su pastilla. */
    color: {
      type: String,
      enum: CATEGORY_COLORS,
      default: DEFAULT_CATEGORY_COLOR,
    },
    sortOrder: { type: Number, required: true, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export type CategoryDocument = InferSchemaType<typeof categorySchema> & {
  _id: mongoose.Types.ObjectId;
};

export const Category: Model<CategoryDocument> =
  mongoose.models.Category ??
  mongoose.model<CategoryDocument>("Category", categorySchema);
