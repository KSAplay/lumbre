import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

/** Roles del personal que usan los paneles staff (login por PIN). */
export const STAFF_ROLES = [
  "recepcion",
  "cocina",
  "camarero",
  "backoffice",
] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];

const staffSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    /**
     * Hash del PIN; nunca se expone en consultas por defecto.
     * Todos los empleados de `cocina` comparten el mismo PIN (un único monitor KDS).
     */
    pinHash: { type: String, required: true, select: false },
    /** Móvil de contacto: 9 dígitos, empieza por 6 o 7. */
    phone: { type: String, required: true, trim: true },
    role: {
      type: String,
      required: true,
      enum: STAFF_ROLES,
    },
    imageUrl: { type: String, trim: true, default: undefined },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export type StaffDocument = InferSchemaType<typeof staffSchema> & {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
};

export const Staff: Model<StaffDocument> =
  mongoose.models.Staff ?? mongoose.model<StaffDocument>("Staff", staffSchema);
