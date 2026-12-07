import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChartNoAxesCombined,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { getSalesSeries } from "../../services/adminStatsService";
import { SOCKET_EVENTS } from "../../services/socketEvents";
import { useSocketRefresh } from "../../hooks/useSocketRefresh";
import type { SalesPoint, SalesRange, SalesSeries } from "../../types/admin";
import { formatEuro } from "../../utils/money";
import { AdminAreaChart, type AreaChartPoint } from "./AdminAreaChart";

type Metric = "revenue" | "tables" | "ticket";

const METRICS: { id: Metric; label: string }[] = [
  { id: "revenue", label: "Recaudación" },
  { id: "tables", label: "Mesas" },
  { id: "ticket", label: "Ticket medio" },
];

const RANGES: { id: SalesRange; label: string }[] = [
  { id: 7, label: "7 días" },
  { id: 30, label: "30 días" },
  { id: 90, label: "90 días" },
];

const DAY_LABEL = new Intl.DateTimeFormat("es-ES", {
  day: "numeric",
  month: "short",
});
const DAY_TITLE = new Intl.DateTimeFormat("es-ES", {
  weekday: "long",
  day: "numeric",
  month: "long",
});

/** Convierte `YYYY-MM-DD` en fecha local (sin desfase de zona horaria). */
function parseDay(key: string): Date {
  const [year = 0, month = 1, day = 1] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function metricValue(point: SalesPoint, metric: Metric): number {
  if (metric === "revenue") return point.revenue;
  if (metric === "tables") return point.tablesPaid;
  return point.averageTicket;
}

/** Valor de la métrica sobre unos totales (periodo completo o anterior). */
function aggregateValue(
  totals: { revenue: number; tablesPaid: number },
  metric: Metric,
): number {
  if (metric === "revenue") return totals.revenue;
  if (metric === "tables") return totals.tablesPaid;
  return totals.tablesPaid > 0 ? totals.revenue / totals.tablesPaid : 0;
}

const formatCount = (value: number) => String(Math.round(value));
const formatAxisEuro = (value: number) => `${Math.round(value)} €`;

/**
 * Evolución de ventas: gráfica de área con rango y métrica seleccionables
 * y cifras de comparación con el periodo anterior.
 */
export const AdminSalesEvolution = ({
  className = "",
}: {
  className?: string;
}) => {
  const [range, setRange] = useState<SalesRange>(30);
  const [metric, setMetric] = useState<Metric>("revenue");
  const [series, setSeries] = useState<SalesSeries | null>(null);
  const [failedRange, setFailedRange] = useState<SalesRange | null>(null);

  useEffect(() => {
    let cancelled = false;
    getSalesSeries(range)
      .then((data) => {
        if (cancelled) return;
        setSeries(data);
        setFailedRange(null);
      })
      .catch(() => {
        if (!cancelled) setFailedRange(range);
      });
    return () => {
      cancelled = true;
    };
  }, [range]);

  const refresh = useCallback(() => {
    getSalesSeries(range)
      .then((data) => {
        setSeries(data);
        setFailedRange(null);
      })
      .catch(() => {
        /* el siguiente evento reintenta */
      });
  }, [range]);

  useSocketRefresh([SOCKET_EVENTS.STATS_UPDATED], refresh);

  const ready = series !== null && series.days === range;
  const failed = failedRange === range;

  const view = useMemo(() => {
    if (!series) return null;
    const points = series.points;
    const totals = points.reduce(
      (acc, p) => ({
        revenue: acc.revenue + p.revenue,
        tablesPaid: acc.tablesPaid + p.tablesPaid,
      }),
      { revenue: 0, tablesPaid: 0 },
    );
    const values = points.map((p) => metricValue(p, metric));
    const activeValues = points
      .filter((p) => p.tablesPaid > 0)
      .map((p) => metricValue(p, metric));
    const total = aggregateValue(totals, metric);
    const average =
      activeValues.length > 0
        ? activeValues.reduce((sum, v) => sum + v, 0) / activeValues.length
        : 0;
    const bestIndex = values.reduce(
      (best, value, index) => (value > (values[best] ?? 0) ? index : best),
      0,
    );
    const previous = aggregateValue(series.previous, metric);
    const change = previous > 0 ? ((total - previous) / previous) * 100 : null;
    return { points, total, average, bestIndex, change };
  }, [series, metric]);

  const format = metric === "tables" ? formatCount : formatEuro;
  const formatAxis = metric === "tables" ? formatCount : formatAxisEuro;

  const chartPoints: AreaChartPoint[] = useMemo(
    () =>
      (view?.points ?? []).map((point) => {
        const date = parseDay(point.date);
        return {
          label: DAY_LABEL.format(date),
          title: DAY_TITLE.format(date),
          value: metricValue(point, metric),
        };
      }),
    [view, metric],
  );

  const best = view ? view.points[view.bestIndex] : undefined;

  return (
    <section
      className={`flex min-h-96 flex-col rounded-lg bg-canvas-white p-5 shadow-sm ring-1 ring-slate-50 ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-terracotta-100 text-terracotta-400">
            <ChartNoAxesCombined className="size-5" strokeWidth={2.2} />
          </span>
          <div>
            <h2 className="text-base font-bold text-text-main">Evolución</h2>
            <p className="text-sm text-text-muted">
              Comparativa con el periodo anterior de igual duración.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            ariaLabel="Métrica"
            options={METRICS}
            value={metric}
            onChange={setMetric}
          />
          <Segmented
            ariaLabel="Rango"
            options={RANGES}
            value={range}
            onChange={setRange}
          />
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Total del periodo"
          value={view && ready ? format(view.total) : "—"}
        />
        <Stat
          label="Media diaria"
          value={view && ready ? format(view.average) : "—"}
        />
        <Stat
          label="Mejor día"
          value={
            view && ready
              ? format(metricValue(best ?? emptyPoint, metric))
              : "—"
          }
          hint={
            ready && best ? DAY_TITLE.format(parseDay(best.date)) : undefined
          }
        />
        <Stat
          label="Frente al periodo anterior"
          value={
            view && ready && view.change !== null
              ? `${view.change > 0 ? "+" : ""}${view.change.toFixed(1)}%`
              : "—"
          }
          trend={view && ready ? view.change : null}
        />
      </div>

      <div className="mt-4 min-h-56 flex-1">
        {failed ? (
          <p className="flex h-full items-center justify-center text-sm text-text-muted">
            No se pudo cargar la evolución de ventas.
          </p>
        ) : ready ? (
          <AdminAreaChart
            points={chartPoints}
            formatValue={format}
            formatAxis={formatAxis}
            ariaLabel={`Evolución de ${
              METRICS.find((m) => m.id === metric)?.label.toLowerCase() ?? ""
            } de los últimos ${range} días`}
          />
        ) : (
          <div className="h-full min-h-56 animate-pulse rounded-lg bg-canvas-muted" />
        )}
      </div>
    </section>
  );
};

const emptyPoint: SalesPoint = {
  date: "",
  revenue: 0,
  tablesPaid: 0,
  averageTicket: 0,
};

type SegmentedProps<T extends string | number> = {
  ariaLabel: string;
  options: { id: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
};

const Segmented = <T extends string | number>({
  ariaLabel,
  options,
  value,
  onChange,
}: SegmentedProps<T>) => (
  <div
    role="group"
    aria-label={ariaLabel}
    className="flex rounded-lg bg-canvas-dim/40 p-1"
  >
    {options.map((option) => {
      const active = option.id === value;
      return (
        <button
          key={option.id}
          type="button"
          aria-pressed={active}
          onClick={() => onChange(option.id)}
          className={`cursor-pointer rounded-md px-3 py-1.5 text-[13px] font-semibold whitespace-nowrap transition-colors ${
            active
              ? "bg-canvas-white text-text-main shadow-sm"
              : "text-text-muted hover:text-text-main"
          }`}
        >
          {option.label}
        </button>
      );
    })}
  </div>
);

type StatProps = {
  label: string;
  value: string;
  hint?: string | undefined;
  /** Variación porcentual; pinta la cifra en verde o rojo según su signo. */
  trend?: number | null;
};

const Stat = ({ label, value, hint, trend }: StatProps) => {
  const TrendIcon: LucideIcon | null =
    trend === null || trend === undefined
      ? null
      : trend >= 0
        ? TrendingUp
        : TrendingDown;
  const tone =
    trend === null || trend === undefined
      ? "text-text-main"
      : trend >= 0
        ? "text-toast-green"
        : "text-toast-red";

  return (
    <div className="rounded-lg bg-canvas-muted px-4 py-3">
      <p className="text-[11px] font-semibold tracking-wide text-text-muted uppercase">
        {label}
      </p>
      <p
        className={`mt-1 flex items-center gap-1.5 text-xl font-bold tabular-nums ${tone}`}
      >
        {TrendIcon && <TrendIcon className="size-5" strokeWidth={2.4} />}
        {value}
      </p>
      {hint && (
        <p className="mt-0.5 truncate text-xs text-text-muted capitalize">
          {hint}
        </p>
      )}
    </div>
  );
};
