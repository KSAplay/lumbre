import fs from "node:fs/promises";
import type { Request, Response } from "express";
import mongoose, { type HydratedDocument } from "mongoose";
import {
  CATEGORY_COLORS,
  Category,
  DEFAULT_CATEGORY_COLOR,
  type CategoryColor,
} from "../models/Category.js";
import { MenuItem, type MenuItemDocument } from "../models/MenuItem.js";
import { Order } from "../models/Order.js";
import { Shift } from "../models/Shift.js";
import { removeUploadedFile } from "../middleware/upload.middleware.js";
import { HttpError } from "../utils/httpError.js";
import { roundCurrency } from "../utils/money.js";
import { slugifyCategory } from "../utils/slugify.js";
import { SOCKET_EVENTS, SOCKET_ROOMS, MENU_ROOMS } from "../sockets/events.js";
import { emitTo } from "../sockets/io.js";

type CategoryLean = {
  _id: mongoose.Types.ObjectId;
  slug: string;
  name: string;
  color?: string | null;
  sortOrder: number;
  active?: boolean;
};

type DishLean = {
  code: number;
  name: string;
  price: number;
  category: CategoryLean | mongoose.Types.ObjectId | null;
  imageUrl?: string | null;
  isAvailable?: boolean;
};

function mapDish(item: DishLean) {
  const cat =
    item.category && typeof item.category === "object" && "slug" in item.category
      ? item.category
      : null;
  return {
    id: item.code,
    name: item.name,
    price: item.price,
    category: cat?.slug ?? "",
    imageUrl: item.imageUrl ?? "",
    isAvailable: item.isAvailable !== false,
  };
}

function mapCategory(c: CategoryLean, dishCount = 0) {
  return {
    id: c.slug,
    label: c.name,
    color: c.color ?? DEFAULT_CATEGORY_COLOR,
    sortOrder: c.sortOrder,
    active: c.active !== false,
    dishCount,
  };
}

function parseColor(value: unknown): CategoryColor {
  if (
    typeof value !== "string" ||
    !CATEGORY_COLORS.includes(value as CategoryColor)
  ) {
    throw new HttpError(400, "El color de la categoría no es válido");
  }
  return value as CategoryColor;
}

function parseName(value: unknown, label: string): string {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name) throw new HttpError(400, `${label} es obligatorio`);
  return name;
}

/** Longitud máxima del nombre de una categoría. Copia manual de `CATEGORY_NAME_MAX_LENGTH` del frontend. */
const CATEGORY_NAME_MAX_LENGTH = 20;

/**
 * Valida el nombre de una categoría.
 *
 * @throws HttpError 400 si está vacío o supera {@link CATEGORY_NAME_MAX_LENGTH}.
 */
function parseCategoryName(value: unknown): string {
  const name = parseName(value, "El nombre de la categoría");
  if (name.length > CATEGORY_NAME_MAX_LENGTH) {
    throw new HttpError(
      400,
      `El nombre de la categoría admite como máximo ${CATEGORY_NAME_MAX_LENGTH} caracteres`,
    );
  }
  return name;
}

function parsePrice(value: unknown): number {
  const price = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(price) || price < 0) {
    throw new HttpError(400, "El precio no es válido");
  }
  return roundCurrency(price);
}

function parseCode(value: string): number {
  const code = Number(value);
  if (!Number.isInteger(code) || code < 1) {
    throw new HttpError(400, "Código de plato no válido");
  }
  return code;
}

/**
 * Busca la categoría de un plato por su slug.
 *
 * @returns La categoría, o `null` si el valor está vacío (plato sin categoría).
 * @throws HttpError 400 si el slug no corresponde a ninguna categoría.
 */
async function findCategoryBySlug(slug: unknown) {
  if (slug === undefined || slug === null) return null;
  if (typeof slug !== "string") {
    throw new HttpError(400, "La categoría no es válida");
  }
  if (!slug.trim()) return null;
  const category = await Category.findOne({ slug: slug.trim() });
  if (!category) {
    throw new HttpError(400, "Categoría no encontrada");
  }
  return category;
}

/**
 * Marca o limpia `soldOut` en las líneas de tickets que siguen en cocina.
 */
async function syncKitchenSoldOut(
  dishCode: number,
  soldOut: boolean,
): Promise<void> {
  await Order.updateMany(
    { status: "en_cocina", "items.dishCode": dishCode },
    { $set: { "items.$[line].soldOut": soldOut } },
    { arrayFilters: [{ "line.dishCode": dishCode }] },
  );
  emitTo([SOCKET_ROOMS.kitchen], SOCKET_EVENTS.ORDER_STATUS, {
    orderId: "",
    tableId: "",
    status: "en_cocina",
  });
}

/**
 * Calcula el código del siguiente plato.
 *
 * Tiene en cuenta también los códigos que figuran en pedidos y cierres de
 * turno, de modo que borrar el último plato no libere su código: las
 * estadísticas agrupan por `dishCode` y mezclarían dos platos distintos.
 */
async function nextDishCode(): Promise<number> {
  const [last, ordered, closed] = await Promise.all([
    MenuItem.findOne().sort({ code: -1 }).select("code").lean(),
    Order.aggregate<{ max: number }>([
      { $unwind: "$items" },
      { $group: { _id: null, max: { $max: "$items.dishCode" } } },
    ]),
    Shift.aggregate<{ max: number }>([
      { $unwind: "$products" },
      { $group: { _id: null, max: { $max: "$products.dishCode" } } },
    ]),
  ]);
  return Math.max(last?.code ?? 0, ordered[0]?.max ?? 0, closed[0]?.max ?? 0) + 1;
}

/**
 * Lista categorías activas y platos para la carta.
 * Respuesta alineada al frontend: `{ categories, dishes }`.
 */
export async function getMenu(_req: Request, res: Response): Promise<void> {
  const [categories, items] = await Promise.all([
    Category.find({ active: true }).sort({ sortOrder: 1, name: 1 }).lean(),
    MenuItem.find().sort({ code: 1 }).populate("category").lean(),
  ]);

  res.json({
    categories: categories.map((c) => ({
      id: c.slug,
      label: c.name,
      color: c.color ?? DEFAULT_CATEGORY_COLOR,
    })),
    dishes: items.map((item) => mapDish(item as DishLean)),
  });
}

/**
 * Lista todas las categorías (incluidas inactivas) para el backoffice,
 * con el número de platos que usa cada una.
 */
export async function listCategories(
  _req: Request,
  res: Response,
): Promise<void> {
  const [categories, counts] = await Promise.all([
    Category.find().sort({ sortOrder: 1, name: 1 }).lean(),
    MenuItem.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
      { $match: { category: { $ne: null } } },
      { $group: { _id: "$category", count: { $sum: 1 } } },
    ]),
  ]);
  const countById = new Map(counts.map((c) => [String(c._id), c.count]));
  res.json({
    categories: categories.map((c) =>
      mapCategory(c, countById.get(String(c._id)) ?? 0),
    ),
  });
}

/**
 * Crea una categoría de carta.
 */
export async function createCategory(
  req: Request,
  res: Response,
): Promise<void> {
  const name = parseCategoryName(req.body?.name);
  const slug = slugifyCategory(name);
  if (!slug) {
    throw new HttpError(400, "El nombre de la categoría no es válido");
  }

  const exists = await Category.exists({ slug });
  if (exists) {
    throw new HttpError(409, "Ya existe una categoría con ese nombre");
  }

  const color =
    req.body?.color === undefined
      ? DEFAULT_CATEGORY_COLOR
      : parseColor(req.body.color);

  const last = await Category.findOne()
    .sort({ sortOrder: -1 })
    .select("sortOrder")
    .lean();

  const category = await Category.create({
    slug,
    name,
    color,
    sortOrder: (last?.sortOrder ?? 0) + 1,
    active: true,
  });

  emitTo(MENU_ROOMS, SOCKET_EVENTS.MENU_UPDATED, { ok: true });
  res.status(201).json({ category: mapCategory(category) });
}

/**
 * Actualiza nombre, color, orden o visibilidad de una categoría.
 */
export async function patchCategory(
  req: Request,
  res: Response,
): Promise<void> {
  const slug = String(req.params.slug ?? "").trim();
  const category = await Category.findOne({ slug });
  if (!category) {
    throw new HttpError(404, "Categoría no encontrada");
  }

  if (typeof req.body?.name === "string") {
    category.name = parseCategoryName(req.body.name);
  }

  if (req.body?.color !== undefined) {
    category.color = parseColor(req.body.color);
  }

  if (typeof req.body?.sortOrder === "number") {
    if (!Number.isFinite(req.body.sortOrder) || req.body.sortOrder < 0) {
      throw new HttpError(400, "El orden no es válido");
    }
    category.sortOrder = req.body.sortOrder;
  }

  if (typeof req.body?.active === "boolean") {
    category.active = req.body.active;
  }

  await category.save();
  emitTo(MENU_ROOMS, SOCKET_EVENTS.MENU_UPDATED, { ok: true });
  res.json({ category: mapCategory(category) });
}

/**
 * Elimina una categoría vacía.
 *
 * @throws HttpError 404 si no existe.
 * @throws HttpError 409 si algún plato todavía la usa.
 */
export async function deleteCategory(
  req: Request,
  res: Response,
): Promise<void> {
  const slug = String(req.params.slug ?? "").trim();
  const category = await Category.findOne({ slug });
  if (!category) {
    throw new HttpError(404, "Categoría no encontrada");
  }

  const dishCount = await MenuItem.countDocuments({ category: category._id });
  if (dishCount > 0) {
    throw new HttpError(
      409,
      `Mueve o elimina sus ${dishCount} platos antes de borrar la categoría`,
    );
  }

  await category.deleteOne();
  emitTo(MENU_ROOMS, SOCKET_EVENTS.MENU_UPDATED, { ok: true });
  res.json({ ok: true });
}

/**
 * Crea un plato. La foto se sube después a `/menu/platos/:code/imagen`.
 * Sin `category` el plato queda sin categoría y no se muestra en la carta.
 */
export async function createDish(req: Request, res: Response): Promise<void> {
  const name = parseName(req.body?.name, "El nombre");
  const price = parsePrice(req.body?.price);
  const category = await findCategoryBySlug(req.body?.category);
  const isAvailable =
    typeof req.body?.isAvailable === "boolean" ? req.body.isAvailable : true;

  /** El índice único de `code` descarta un código repetido por peticiones simultáneas; se recalcula y se reintenta. */
  let dish: HydratedDocument<MenuItemDocument> | null = null;
  for (let attempt = 1; !dish; attempt += 1) {
    try {
      dish = await MenuItem.create({
        code: await nextDishCode(),
        name,
        price,
        category: category?._id ?? null,
        imageUrl: "",
        isAvailable,
      });
    } catch (err) {
      const duplicate = (err as { code?: unknown } | null)?.code === 11000;
      if (!duplicate || attempt >= 5) throw err;
    }
  }

  emitTo(MENU_ROOMS, SOCKET_EVENTS.MENU_UPDATED, { ok: true });

  res.status(201).json({
    dish: mapDish({
      code: dish.code,
      name: dish.name,
      price: dish.price,
      imageUrl: dish.imageUrl ?? "",
      isAvailable: dish.isAvailable,
      category: category
        ? {
            _id: category._id,
            slug: category.slug,
            name: category.name,
            sortOrder: category.sortOrder,
            active: category.active,
          }
        : null,
    }),
  });
}

/**
 * Actualiza ficha de un plato y, si cambia la disponibilidad, avisa al KDS.
 */
export async function patchDish(req: Request, res: Response): Promise<void> {
  const code = parseCode(String(req.params.code ?? ""));
  const dish = await MenuItem.findOne({ code });
  if (!dish) {
    throw new HttpError(404, "Plato no encontrado");
  }

  const prevAvailable = dish.isAvailable !== false;

  if (typeof req.body?.name === "string") {
    dish.name = parseName(req.body.name, "El nombre");
  }
  if (req.body?.price !== undefined) {
    dish.price = parsePrice(req.body.price);
  }
  if (req.body?.category !== undefined) {
    const category = await findCategoryBySlug(req.body.category);
    dish.category = category?._id ?? null;
  }
  if (typeof req.body?.isAvailable === "boolean") {
    dish.isAvailable = req.body.isAvailable;
  }

  await dish.save();

  if (dish.isAvailable !== prevAvailable) {
    await syncKitchenSoldOut(dish.code, !dish.isAvailable);
  }

  await dish.populate("category");
  emitTo(MENU_ROOMS, SOCKET_EVENTS.MENU_UPDATED, { ok: true });
  res.json({ dish: mapDish(dish.toObject() as DishLean) });
}

/**
 * Elimina un plato y su foto.
 *
 * Las líneas de pedidos y cierres antiguos guardan copia de nombre, precio y
 * código, así que no se tocan. Si el plato seguía en algún ticket de cocina,
 * esa línea se marca como agotada.
 *
 * @throws HttpError 404 si el plato no existe.
 */
export async function deleteDish(req: Request, res: Response): Promise<void> {
  const code = parseCode(String(req.params.code ?? ""));
  const dish = await MenuItem.findOne({ code });
  if (!dish) {
    throw new HttpError(404, "Plato no encontrado");
  }

  const imageUrl = dish.imageUrl;
  await dish.deleteOne();

  if (imageUrl) {
    await removeUploadedFile(imageUrl);
  }
  await syncKitchenSoldOut(code, true);

  emitTo(MENU_ROOMS, SOCKET_EVENTS.MENU_UPDATED, { ok: true });
  res.json({ ok: true });
}

/**
 * Sube o sustituye la foto de un plato.
 */
export async function uploadDishImageHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const code = parseCode(String(req.params.code ?? ""));
  if (!req.file) {
    throw new HttpError(400, "Selecciona una imagen");
  }

  const dish = await MenuItem.findOne({ code });
  if (!dish) {
    await fs.unlink(req.file.path).catch(() => undefined);
    throw new HttpError(404, "Plato no encontrado");
  }

  const imageUrl = `/uploads/dishes/${req.file.filename}`;
  const previous = dish.imageUrl;
  dish.imageUrl = imageUrl;

  try {
    await dish.save();
  } catch (err) {
    await fs.unlink(req.file.path).catch(() => undefined);
    throw err;
  }

  if (previous && previous !== imageUrl) {
    await removeUploadedFile(previous);
  }

  emitTo(MENU_ROOMS, SOCKET_EVENTS.MENU_UPDATED, { ok: true });
  res.json({ ok: true, imageUrl });
}
