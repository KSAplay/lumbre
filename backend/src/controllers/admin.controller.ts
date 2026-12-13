import type { Request, Response } from "express";
import { Category, DEFAULT_CATEGORY_COLOR } from "../models/Category.js";
import { MenuItem } from "../models/MenuItem.js";
import { Order } from "../models/Order.js";
import { Table } from "../models/Table.js";
import { TablePayment } from "../models/TablePayment.js";
import { roundCurrency } from "../utils/money.js";
import { computeSalesSummary, startOfDay } from "../utils/salesStats.js";
import { OCCUPIED_STATUSES } from "../utils/tableSession.js";

/** Productos del día que se envían al panel para filtrarlos por categoría. */
const SUMMARY_PRODUCTS_LIMIT = 24;

/** Rangos admitidos por la serie de ventas, en días. */
const SERIES_RANGES = [7, 30, 90] as const;
const DEFAULT_SERIES_RANGE = 30;

/** Clave `YYYY-MM-DD` en hora local del servidor. */
function dayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * Resumen operativo y económico del día en curso (00:00 local → ahora).
 *
 * Incluye los productos vendidos con su imagen y categoría para que el panel
 * pueda filtrarlos sin nuevas peticiones.
 */
export async function getDaySummary(
  _req: Request,
  res: Response,
): Promise<void> {
  const from = startOfDay();
  const to = new Date();

  const [sales, occupiedTables, kitchenTickets, allCategories] =
    await Promise.all([
      computeSalesSummary(from, to),
      Table.countDocuments({ status: { $in: [...OCCUPIED_STATUSES] } }),
      Order.countDocuments({ status: "en_cocina" }),
      Category.find().sort({ sortOrder: 1 }).lean(),
    ]);

  const dishes = await MenuItem.find({
    code: { $in: sales.products.map((product) => product.dishCode) },
  }).lean();
  const dishByCode = new Map(dishes.map((dish) => [dish.code, dish]));
  const categoryById = new Map(
    allCategories.map((category) => [String(category._id), category]),
  );
  const categories = allCategories.filter((category) => category.active);

  const products = sales.products.map((product) => {
    const dish = dishByCode.get(product.dishCode);
    const category = dish?.category
      ? categoryById.get(String(dish.category))
      : undefined;
    return {
      name: product.name,
      quantity: product.quantity,
      revenue: product.revenue,
      imageUrl: dish?.imageUrl ?? "",
      categorySlug: category?.slug ?? "",
      categoryName: category?.name ?? "",
      categoryColor: category?.color ?? "",
    };
  });

  const productsRevenue = products.reduce((sum, p) => sum + p.revenue, 0);
  const totalUnits = products.reduce((sum, p) => sum + p.quantity, 0);
  const top = products[0] ?? null;

  res.json({
    totalRevenue: sales.totalRevenue,
    averageTicket: sales.averageTicket,
    tablesPaid: sales.tablesPaid,
    guestsServed: sales.guestsServed,
    totalUnits,
    topDish: top
      ? {
          ...top,
          revenueShare:
            productsRevenue > 0
              ? Math.round((top.revenue / productsRevenue) * 100)
              : 0,
        }
      : null,
    topProducts: products.slice(0, SUMMARY_PRODUCTS_LIMIT),
    categories: categories.map((category) => ({
      slug: category.slug,
      name: category.name,
      color: category.color ?? DEFAULT_CATEGORY_COLOR,
    })),
    occupiedTables,
    kitchenTickets,
  });
}

/**
 * Serie diaria de cobros para la gráfica de evolución.
 *
 * Devuelve un punto por día del rango (con ceros en los días sin ventas,
 * incluido hoy de forma parcial) y los totales del periodo inmediatamente
 * anterior de igual longitud para calcular la variación.
 *
 * El rango llega en `?days=` y solo admite 7, 30 o 90; cualquier otro valor
 * usa 30.
 */
export async function getSalesSeries(
  req: Request,
  res: Response,
): Promise<void> {
  const requested = Number(req.query.days);
  const days = (SERIES_RANGES as readonly number[]).includes(requested)
    ? requested
    : DEFAULT_SERIES_RANGE;

  const today = startOfDay();
  const periodStart = new Date(today);
  periodStart.setDate(periodStart.getDate() - (days - 1));
  const previousStart = new Date(periodStart);
  previousStart.setDate(previousStart.getDate() - days);

  const payments = await TablePayment.find({
    paidAt: { $gte: previousStart },
  }).lean();

  const byDay = new Map<string, { revenue: number; tablesPaid: number }>();
  const previous = { revenue: 0, tablesPaid: 0 };
  for (const payment of payments) {
    if (payment.paidAt < periodStart) {
      previous.revenue += payment.total;
      previous.tablesPaid += 1;
      continue;
    }
    const key = dayKey(payment.paidAt);
    const current = byDay.get(key) ?? { revenue: 0, tablesPaid: 0 };
    current.revenue += payment.total;
    current.tablesPaid += 1;
    byDay.set(key, current);
  }

  const points = Array.from({ length: days }, (_, index) => {
    const date = new Date(periodStart);
    date.setDate(date.getDate() + index);
    const key = dayKey(date);
    const day = byDay.get(key) ?? { revenue: 0, tablesPaid: 0 };
    return {
      date: key,
      revenue: roundCurrency(day.revenue),
      tablesPaid: day.tablesPaid,
      averageTicket:
        day.tablesPaid > 0 ? roundCurrency(day.revenue / day.tablesPaid) : 0,
    };
  });

  res.json({
    days,
    points,
    previous: {
      revenue: roundCurrency(previous.revenue),
      tablesPaid: previous.tablesPaid,
      averageTicket:
        previous.tablesPaid > 0
          ? roundCurrency(previous.revenue / previous.tablesPaid)
          : 0,
    },
  });
}
