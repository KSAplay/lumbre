import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";

export type AreaChartPoint = {
  /** Etiqueta corta del eje X. */
  label: string;
  value: number;
  /** Título del tooltip (fecha completa). */
  title: string;
};

type AdminAreaChartProps = {
  points: AreaChartPoint[];
  formatValue: (value: number) => string;
  /** Formato compacto para el eje Y; por defecto `formatValue`. */
  formatAxis?: (value: number) => string;
  ariaLabel: string;
};

const PAD = { top: 16, right: 16, bottom: 30, left: 56 } as const;
const Y_TICKS = 4;
const MIN_LABEL_SPACING_PX = 72;

/**
 * Redondea un valor al siguiente número "bonito" (1, 2, 5 o 10 × 10ⁿ).
 *
 * @param value - Paso mínimo necesario; los valores no positivos devuelven 1.
 */
function niceCeil(value: number): number {
  if (value <= 0) return 1;
  const exponent = Math.floor(Math.log10(value));
  const base = 10 ** exponent;
  const fraction = value / base;
  const step = [1, 2, 5, 10].find((candidate) => fraction <= candidate);
  return (step ?? 10) * base;
}

/**
 * Gráfica de área: línea suave con relleno degradado, cuadrícula y tooltip
 * al pasar el puntero. Se ajusta al tamaño de su contenedor.
 */
export const AdminAreaChart = ({
  points,
  formatValue,
  formatAxis,
  ariaLabel,
}: AdminAreaChartProps) => {
  const gradientId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [hovered, setHovered] = useState<number | null>(null);

  useLayoutEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const measure = () =>
      setSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const plotWidth = Math.max(0, size.width - PAD.left - PAD.right);
  const plotHeight = Math.max(0, size.height - PAD.top - PAD.bottom);
  /** Tope del eje Y: múltiplo exacto de un paso "bonito" para que las marcas sean redondas. */
  const maxValue =
    niceCeil(Math.max(0, ...points.map((p) => p.value)) / Y_TICKS) * Y_TICKS;
  const count = points.length;

  const xAt = (index: number) =>
    PAD.left + (count > 1 ? (index / (count - 1)) * plotWidth : plotWidth / 2);
  const yAt = (value: number) =>
    PAD.top + plotHeight - (value / maxValue) * plotHeight;

  const coords = points.map((point, index) => ({
    x: xAt(index),
    y: yAt(point.value),
  }));

  const linePath = coords
    .map((point, index) => {
      if (index === 0) return `M ${point.x} ${point.y}`;
      const prev = coords[index - 1];
      if (!prev) return "";
      const midX = (prev.x + point.x) / 2;
      return `C ${midX} ${prev.y} ${midX} ${point.y} ${point.x} ${point.y}`;
    })
    .join(" ");
  const first = coords[0];
  const last = coords[coords.length - 1];
  const areaPath =
    first && last
      ? `${linePath} L ${last.x} ${PAD.top + plotHeight} L ${first.x} ${PAD.top + plotHeight} Z`
      : "";

  const labelEvery = Math.max(
    1,
    Math.ceil(
      MIN_LABEL_SPACING_PX / Math.max(1, plotWidth / Math.max(1, count - 1)),
    ),
  );

  const handlePointerMove = (event: PointerEvent<SVGRectElement>) => {
    if (count === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - rect.left) / Math.max(1, rect.width);
    setHovered(
      Math.min(count - 1, Math.max(0, Math.round(ratio * (count - 1)))),
    );
  };

  const active = hovered !== null ? points[hovered] : undefined;
  const activeCoord = hovered !== null ? coords[hovered] : undefined;
  const axisFormat = formatAxis ?? formatValue;

  return (
    <div ref={containerRef} className="relative h-full min-h-56 w-full">
      {size.width > 0 && size.height > 0 && (
        <svg
          width={size.width}
          height={size.height}
          role="img"
          aria-label={ariaLabel}
          className="absolute inset-0 overflow-visible"
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor="var(--color-terracotta-300)"
                stopOpacity="0.32"
              />
              <stop
                offset="100%"
                stopColor="var(--color-terracotta-300)"
                stopOpacity="0.02"
              />
            </linearGradient>
          </defs>

          {Array.from({ length: Y_TICKS + 1 }, (_, tick) => {
            const value = (maxValue / Y_TICKS) * tick;
            const y = yAt(value);
            return (
              <g key={tick}>
                <line
                  x1={PAD.left}
                  x2={size.width - PAD.right}
                  y1={y}
                  y2={y}
                  stroke="var(--color-slate-50)"
                  strokeDasharray={tick === 0 ? undefined : "4 4"}
                />
                <text
                  x={PAD.left - 10}
                  y={y}
                  textAnchor="end"
                  dominantBaseline="middle"
                  className="fill-text-muted text-xs tabular-nums"
                >
                  {axisFormat(value)}
                </text>
              </g>
            );
          })}

          {points.map((point, index) =>
            index % labelEvery === 0 ? (
              <text
                key={point.title}
                x={xAt(index)}
                y={size.height - 8}
                textAnchor="middle"
                className="fill-text-muted text-xs"
              >
                {point.label}
              </text>
            ) : null,
          )}

          <path d={areaPath} fill={`url(#${gradientId})`} />
          <path
            d={linePath}
            fill="none"
            stroke="var(--color-terracotta-300)"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {activeCoord && (
            <g pointerEvents="none">
              <line
                x1={activeCoord.x}
                x2={activeCoord.x}
                y1={PAD.top}
                y2={PAD.top + plotHeight}
                stroke="var(--color-terracotta-200)"
                strokeDasharray="4 4"
              />
              <circle
                cx={activeCoord.x}
                cy={activeCoord.y}
                r={5}
                fill="var(--color-canvas-white)"
                stroke="var(--color-terracotta-300)"
                strokeWidth={2.5}
              />
            </g>
          )}

          <rect
            x={PAD.left}
            y={PAD.top}
            width={plotWidth}
            height={plotHeight}
            fill="transparent"
            onPointerMove={handlePointerMove}
            onPointerLeave={() => setHovered(null)}
          />
        </svg>
      )}

      {active && activeCoord && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg bg-text-main px-3 py-2 text-xs whitespace-nowrap text-white shadow-lg"
          style={{
            left: Math.min(
              Math.max(activeCoord.x, 70),
              Math.max(70, size.width - 70),
            ),
            top: Math.max(activeCoord.y - 12, 56),
          }}
        >
          <p className="font-medium text-white/70 capitalize">{active.title}</p>
          <p className="mt-0.5 text-sm font-bold tabular-nums">
            {formatValue(active.value)}
          </p>
        </div>
      )}
    </div>
  );
};
