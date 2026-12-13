import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Armchair,
  ChartNoAxesCombined,
  ChefHat,
  CircleCheckBig,
  CookingPot,
  LayoutDashboard,
  ReceiptText,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import { LoadErrorState } from "../ui/LoadErrorState";
import { mediaUrl } from "../../config/api";
import { getDaySummary } from "../../services/adminStatsService";
import { SOCKET_EVENTS } from "../../services/socketEvents";
import { useSocketRefresh } from "../../hooks/useSocketRefresh";
import type { DaySummary, SoldProduct } from "../../types/admin";
import { formatEuro } from "../../utils/money";
import { AdminSalesEvolution } from "./AdminSalesEvolution";
import { AdminSelect } from "./AdminSelect";
import { Tag } from "../ui/Tag";

/** Productos que se muestran en "Ventas del día": dos columnas de tres. */
const SALES_LIST_SIZE = 6;
const ALL_CATEGORIES = "all";

/** Paletas de los indicadores, con las clases completas para que Tailwind las detecte. */
const KPI_TONES = {
  purple: {
    bar: "bg-tag-purple",
    tile: "bg-tag-purple-soft text-tag-purple",
    glow: "from-tag-purple-soft/60",
    watermark: "text-tag-purple-soft",
    hint: "bg-tag-purple-soft text-tag-purple",
  },
  green: {
    bar: "bg-tag-green",
    tile: "bg-tag-green-soft text-tag-green",
    glow: "from-tag-green-soft/60",
    watermark: "text-tag-green-soft",
    hint: "bg-tag-green-soft text-tag-green",
  },
  blue: {
    bar: "bg-tag-blue",
    tile: "bg-tag-blue-soft text-tag-blue",
    glow: "from-tag-blue-soft/60",
    watermark: "text-tag-blue-soft",
    hint: "bg-tag-blue-soft text-tag-blue",
  },
  orange: {
    bar: "bg-tag-orange",
    tile: "bg-tag-orange-soft text-tag-orange",
    glow: "from-tag-orange-soft/60",
    watermark: "text-tag-orange-soft",
    hint: "bg-tag-orange-soft text-tag-orange",
  },
} as const;

type KpiCardProps = {
  label: string;
  value: string;
  hint?: string | undefined;
  icon: LucideIcon;
  tone: keyof typeof KPI_TONES;
};

/**
 * Panel de resumen: recaudación y estado en vivo, producto estrella, ventas
 * del día por categoría y evolución histórica.
 */
export const AdminDashboardPanel = () => {
  const [summary, setSummary] = useState<DaySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [category, setCategory] = useState(ALL_CATEGORIES);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const data = await getDaySummary();
        if (!cancelled) setSummary(data);
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshSummary = useCallback(async () => {
    try {
      const data = await getDaySummary();
      setSummary(data);
      setError(false);
    } catch {
      /* el siguiente evento reintenta */
    }
  }, []);

  useSocketRefresh([SOCKET_EVENTS.STATS_UPDATED], () => {
    void refreshSummary();
  });

  const visibleProducts = useMemo(() => {
    const products = summary?.topProducts ?? [];
    const filtered =
      category === ALL_CATEGORIES
        ? products
        : products.filter((product) => product.categorySlug === category);
    return filtered.slice(0, SALES_LIST_SIZE);
  }, [summary, category]);

  const categoryOptions = useMemo(
    () => [
      { value: ALL_CATEGORIES, label: "Todas las categorías" },
      ...(summary?.categories ?? []).map((item) => ({
        value: item.slug,
        label: item.name,
        pillColor: item.color,
      })),
    ],
    [summary],
  );

  if (loading) return <DashboardSkeleton />;

  if (error || !summary) {
    return (
      <LoadErrorState
        icon={LayoutDashboard}
        title="No se pudo cargar el resumen"
      />
    );
  }

  const listRevenue = visibleProducts.reduce((sum, p) => sum + p.revenue, 0);
  const maxQuantity = visibleProducts.reduce(
    (max, product) => Math.max(max, product.quantity),
    0,
  );

  return (
    <div className="flex flex-1 flex-col gap-4">
      <header>
        <h1 className="text-xl font-bold text-text-main">Resumen del día</h1>
        <p className="mt-1 text-sm text-text-muted">
          Recaudación de hoy y estado operativo de sala y cocina.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 xl:flex-1 xl:grid-rows-[auto_1fr]">
        <TopDishCard summary={summary} />

        <div className="grid grid-cols-2 gap-4 lg:col-span-7 xl:col-span-5 xl:col-start-1 xl:row-start-1 xl:grid-rows-[auto_1fr_1fr]">
          <article className="relative col-span-2 flex items-center gap-4 overflow-hidden rounded-lg bg-terracotta-100/70 p-5 ring-1 ring-terracotta-200/70">
            <span className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-canvas-white text-terracotta-400 shadow-sm">
              <ChartNoAxesCombined className="size-7" strokeWidth={2.2} />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold tracking-wide text-terracotta-500 uppercase">
                Total recaudado hoy
              </p>
              <p className="mt-0.5 text-4xl font-black text-terracotta-400 tabular-nums">
                {formatEuro(summary.totalRevenue)}
              </p>
              <p className="mt-0.5 text-xs font-medium text-terracotta-500/80">
                {summary.tablesPaid} mesas cobradas · {summary.totalUnits}{" "}
                unidades vendidas
              </p>
            </div>
            <ChartNoAxesCombined
              aria-hidden
              className="pointer-events-none absolute -right-4 -bottom-6 size-36 text-terracotta-200/50"
              strokeWidth={1.5}
            />
          </article>

          <KpiCard
            label="Ticket medio"
            value={formatEuro(summary.averageTicket)}
            icon={ReceiptText}
            tone="purple"
          />
          <KpiCard
            label="Mesas cobradas"
            value={String(summary.tablesPaid)}
            hint={
              summary.guestsServed > 0
                ? `${summary.guestsServed} comensales`
                : undefined
            }
            icon={CircleCheckBig}
            tone="green"
          />
          <KpiCard
            label="Mesas ocupadas ahora"
            value={String(summary.occupiedTables)}
            icon={Armchair}
            tone="blue"
          />
          <KpiCard
            label="Tickets en cocina"
            value={String(summary.kitchenTickets)}
            icon={CookingPot}
            tone="orange"
          />
        </div>

        <section className="rounded-lg bg-canvas-white p-5 shadow-sm ring-1 ring-slate-50 lg:col-span-12 xl:col-span-7 xl:col-start-6 xl:row-start-1">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-latte-100 text-latte-500">
                <UtensilsCrossed className="size-5" strokeWidth={2.2} />
              </span>
              <div>
                <h2 className="text-base font-bold text-text-main">
                  Ventas del día
                </h2>
                <p className="flex items-center gap-1.5 text-sm text-text-muted">
                  <ChartNoAxesCombined
                    className="size-4 text-terracotta-300"
                    strokeWidth={2.2}
                  />
                  Total{" "}
                  <span className="font-bold text-text-main tabular-nums">
                    {formatEuro(listRevenue)}
                  </span>{" "}
                  en estos {visibleProducts.length} productos
                </p>
              </div>
            </div>

            <AdminSelect
              value={category}
              onChange={setCategory}
              options={categoryOptions}
              active={category !== ALL_CATEGORIES}
              ariaLabel="Filtrar ventas por categoría"
              className="w-56"
            />
          </div>

          {visibleProducts.length === 0 ? (
            <p className="py-8 text-center text-sm text-text-muted">
              {category === ALL_CATEGORIES
                ? "Sin ventas aún"
                : "Sin ventas de esta categoría hoy"}
            </p>
          ) : (
            <ul className="mt-4 grid grid-cols-1 gap-x-6 gap-y-3 lg:grid-flow-col lg:grid-cols-2 lg:grid-rows-3">
              {visibleProducts.map((product, index) => (
                <SalesRow
                  key={product.name}
                  rank={index + 1}
                  product={product}
                  width={
                    maxQuantity > 0
                      ? Math.max(8, (product.quantity / maxQuantity) * 100)
                      : 0
                  }
                />
              ))}
            </ul>
          )}
        </section>

        <AdminSalesEvolution className="lg:col-span-12 xl:col-span-7 xl:col-start-6 xl:row-start-2" />
      </div>
    </div>
  );
};

/** Imagen de plato con icono de reserva si falta o no carga. */
const DishImage = ({ src, className }: { src: string; className: string }) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const url = mediaUrl(src);

  if (!url || failedSrc === url) {
    return (
      <span
        className={`flex items-center justify-center bg-canvas-muted text-text-muted ${className}`}
      >
        <UtensilsCrossed className="size-1/3" strokeWidth={1.75} />
      </span>
    );
  }

  return (
    <img
      src={url}
      alt=""
      className={`object-cover ${className}`}
      onError={() => setFailedSrc(url)}
    />
  );
};

const TopDishCard = ({ summary }: { summary: DaySummary }) => {
  const dish = summary.topDish;

  return (
    <article className="flex flex-col overflow-hidden rounded-lg bg-canvas-white shadow-sm ring-1 ring-slate-50 lg:col-span-5 xl:col-start-1 xl:row-start-2">
      <div className="relative min-h-44 flex-1">
        {dish ? (
          <DishImage
            src={dish.imageUrl}
            className="absolute inset-0 size-full"
          />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center bg-canvas-muted text-text-muted">
            <ChefHat className="size-12" strokeWidth={1.5} />
          </span>
        )}
        <span className="absolute top-3 left-3 flex items-center gap-1.5 rounded-full bg-canvas-white/95 px-3 py-1 text-xs font-bold text-latte-500 shadow-sm">
          <ChefHat className="size-4" strokeWidth={2.4} />
          Plato más vendido
        </span>
      </div>

      <div className="p-4">
        {dish ? (
          <>
            {dish.categorySlug && (
              <Tag color={dish.categoryColor}>{dish.categoryName}</Tag>
            )}
            <h2 className="mt-1.5 line-clamp-2 text-lg leading-snug font-bold text-text-main">
              {dish.name}
            </h2>
            <ul className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
              <li>
                <Tag color="latte" className="tabular-nums">
                  {dish.quantity} uds
                </Tag>
              </li>
              <li>
                <Tag color="terracotta" className="tabular-nums">
                  {formatEuro(dish.revenue)}
                </Tag>
              </li>
              <li>
                <Tag color="none" className="tabular-nums">
                  {dish.revenueShare}% de las ventas
                </Tag>
              </li>
            </ul>
          </>
        ) : (
          <>
            <h2 className="text-lg font-bold text-text-main">Sin ventas aún</h2>
            <p className="mt-1 text-sm text-text-muted">
              El plato estrella aparecerá con el primer cobro del día.
            </p>
          </>
        )}
      </div>
    </article>
  );
};

const KpiCard = ({ label, value, hint, icon: Icon, tone }: KpiCardProps) => {
  const colors = KPI_TONES[tone];

  return (
    <article className="relative flex items-center gap-3.5 overflow-hidden rounded-lg bg-canvas-white p-4 pl-5 shadow-sm ring-1 ring-slate-50">
      <span
        aria-hidden
        className={`absolute inset-y-0 left-0 w-1.5 ${colors.bar}`}
      />
      <span
        aria-hidden
        className={`pointer-events-none absolute inset-0 bg-linear-to-br to-transparent to-60% ${colors.glow}`}
      />
      <Icon
        aria-hidden
        className={`pointer-events-none absolute -right-3 -bottom-4 size-24 ${colors.watermark}`}
        strokeWidth={1.5}
      />
      <span
        className={`relative flex size-12 shrink-0 items-center justify-center rounded-lg shadow-sm ${colors.tile}`}
      >
        <Icon className="size-6" strokeWidth={2.2} />
      </span>
      <div className="relative min-w-0">
        <p className="text-[11px] leading-tight font-semibold tracking-wide text-text-muted uppercase">
          {label}
        </p>
        <p className="truncate text-3xl leading-tight font-black text-text-main tabular-nums">
          {value}
        </p>
        {hint && (
          <p
            className={`mt-0.5 inline-block max-w-full truncate rounded-full px-2 py-0.5 text-xs font-semibold ${colors.hint}`}
          >
            {hint}
          </p>
        )}
      </div>
    </article>
  );
};

type SalesRowProps = {
  rank: number;
  product: SoldProduct;
  /** Largo de la barra, de 0 a 100. */
  width: number;
};

const SalesRow = ({ rank, product, width }: SalesRowProps) => (
  <li className="flex items-center gap-2.5 rounded-lg bg-canvas-muted/70 p-2">
    <span className="w-4 shrink-0 text-center text-sm font-black text-text-muted tabular-nums">
      {rank}
    </span>
    <DishImage src={product.imageUrl} className="size-10 shrink-0 rounded-lg" />
    <div className="min-w-0 flex-1">
      <div className="flex items-baseline justify-between gap-2">
        <span
          title={product.name}
          className="truncate text-sm font-semibold text-text-main"
        >
          {product.name}
        </span>
        <span className="shrink-0 text-sm font-bold text-text-main tabular-nums">
          {formatEuro(product.revenue)}
        </span>
      </div>
      <div className="mt-1.5 flex items-center gap-2.5">
        <span className="h-2 flex-1 overflow-hidden rounded-full bg-canvas-white">
          <span
            className="block h-full rounded-full bg-terracotta-300"
            style={{ width: `${width}%` }}
          />
        </span>
        <span className="w-14 shrink-0 text-right text-xs font-semibold text-text-muted tabular-nums">
          {product.quantity} uds
        </span>
      </div>
    </div>
  </li>
);

const DashboardSkeleton = () => (
  <div className="flex flex-1 animate-pulse flex-col gap-4" role="status">
    <div className="h-12 w-64 rounded-lg bg-canvas-white/70" />
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 xl:flex-1 xl:grid-rows-[auto_1fr]">
      <div className="h-72 rounded-lg bg-canvas-white shadow-sm ring-1 ring-slate-50 lg:col-span-5 xl:col-start-1 xl:row-start-2 xl:h-auto" />
      <div className="grid grid-cols-2 gap-4 lg:col-span-7 xl:col-span-5 xl:col-start-1 xl:row-start-1">
        <div className="col-span-2 h-28 rounded-lg bg-canvas-white shadow-sm ring-1 ring-slate-50" />
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-24 rounded-lg bg-canvas-white shadow-sm ring-1 ring-slate-50"
          />
        ))}
      </div>
      <div className="h-56 rounded-lg bg-canvas-white shadow-sm ring-1 ring-slate-50 lg:col-span-12 xl:col-span-7 xl:col-start-6 xl:row-start-1" />
      <div className="min-h-96 rounded-lg bg-canvas-white shadow-sm ring-1 ring-slate-50 lg:col-span-12 xl:col-span-7 xl:col-start-6 xl:row-start-2" />
    </div>
  </div>
);
