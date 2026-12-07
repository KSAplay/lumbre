export type SoldProduct = {
  name: string;
  quantity: number;
  revenue: number;
  imageUrl: string;
  categorySlug: string;
  categoryName: string;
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
  categories: { slug: string; name: string }[];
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
};

export type AdminCategory = {
  id: string;
  label: string;
  sortOrder: number;
  active: boolean;
};
