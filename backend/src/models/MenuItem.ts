import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

/**
 * Plato/producto de la carta.
 */
const menuItemSchema = new Schema(
  {
    code: { type: Number, required: true, unique: true, min: 1 },
    name: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
    /** Sin categoría (`null`) el plato no se muestra en la carta ni se puede pedir. */
    category: {
      type: Schema.Types.ObjectId,
      ref: "Category",
      default: null,
      index: true,
    },
    imageUrl: { type: String, trim: true, default: "" },
    isAvailable: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export type MenuItemDocument = InferSchemaType<typeof menuItemSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const MenuItem: Model<MenuItemDocument> =
  mongoose.models.MenuItem ??
  mongoose.model<MenuItemDocument>("MenuItem", menuItemSchema);
