import type { CategoryColor } from "../constants/categoryColors";

export type SoldProduct = {
  name: string;
  quantity: number;
  revenue: number;
  imageUrl: string;
  categorySlug: string;
  categoryName: string;
  /** Clave de color de su categoría; vacía si el plato no tiene categoría. */
  categoryColor: string;
};

export type DaySummary = {
  totalRevenue: number;
  averageTicket: number;
  tablesPaid: number;
  guestsServed: number;
  /** Unidades vendidas hoy, de todos los productos. */
  totalUnits: number;
  /** Producto más vendido; `revenueShare` es su % sobre lo vendido hoy. */
  topDish: (SoldProduct & { revenueShare: number }) | null;
  /** Productos del día ordenados por unidades, de mayor a menor. */
  topProducts: SoldProduct[];
  categories: { slug: string; name: string; color: CategoryColor }[];
  occupiedTables: number;
  kitchenTickets: number;
};

/** Rangos disponibles en la gráfica de evolución, en días. */
export type SalesRange = 7 | 30 | 90;

export type SalesPoint = {
  /** Día en formato `YYYY-MM-DD`. */
  date: string;
  revenue: number;
  tablesPaid: number;
  averageTicket: number;
};

export type SalesSeries = {
  days: SalesRange;
  points: SalesPoint[];
  /** Totales del periodo inmediatamente anterior, de igual longitud. */
  previous: { revenue: number; tablesPaid: number; averageTicket: number };
};

export type RestaurantSettings = {
  restaurantName: string;
  /** `true` para hora de 12 horas; `false` para 24 horas. */
  use12HourClock: boolean;
};

/** Ajustes legibles sin sesión de personal. */
export type PublicSettings = Pick<RestaurantSettings, "use12HourClock">;

export type AdminCategory = {
  id: string;
  label: string;
  color: CategoryColor;
  sortOrder: number;
  active: boolean;
  /** Platos que la usan; con alguno no se puede borrar. */
  dishCount: number;
};
