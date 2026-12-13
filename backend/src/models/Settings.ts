import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

/** Clave del único documento de ajustes del restaurante. */
export const SETTINGS_KEY = "restaurant";

const settingsSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: SETTINGS_KEY },
    restaurantName: {
      type: String,
      required: true,
      trim: true,
      default: "Lumbre",
    },
    /** `true` muestra la hora en formato de 12 horas; `false`, en 24 horas. */
    use12HourClock: { type: Boolean, default: true },
    /**
     * Hash del PIN compartido de cocina.
     * No sale en las respuestas de ajustes.
     */
    kitchenPinHash: { type: String, select: false },
  },
  { timestamps: true },
);

export type SettingsDocument = InferSchemaType<typeof settingsSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const Settings: Model<SettingsDocument> =
  mongoose.models.Settings ??
  mongoose.model<SettingsDocument>("Settings", settingsSchema);

/**
 * Devuelve los ajustes del restaurante, creándolos con valores por defecto si faltan.
 */
export async function getOrCreateSettings() {
  const existing = await Settings.findOne({ key: SETTINGS_KEY });
  if (existing) return existing;
  return Settings.create({ key: SETTINGS_KEY });
}

/**
 * Lee el hash del PIN compartido de cocina.
 *
 * @returns Hash guardado, o `null` si todavía no se ha configurado.
 */
export async function readKitchenPinHash(): Promise<string | null> {
  const settings = await Settings.findOne({ key: SETTINGS_KEY }).select(
    "+kitchenPinHash",
  );
  return settings?.kitchenPinHash ?? null;
}

/**
 * Guarda el hash del PIN compartido de cocina.
 *
 * @param pinHash - Hash bcrypt ya calculado.
 */
export async function saveKitchenPinHash(pinHash: string): Promise<void> {
  const settings = await Settings.findOne({ key: SETTINGS_KEY }).select(
    "+kitchenPinHash",
  );
  if (!settings) {
    await Settings.create({
      key: SETTINGS_KEY,
      restaurantName: "Lumbre",
      kitchenPinHash: pinHash,
    });
    return;
  }
  settings.kitchenPinHash = pinHash;
  await settings.save();
}
