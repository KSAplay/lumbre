import type { LucideIcon } from "lucide-react";
import {
  CalendarClock,
  Check,
  ClipboardList,
  Clock,
  HandPlatter,
  ReceiptEuro,
  Sparkles,
} from "lucide-react";
import type { TableStatus } from "../types/table";

/** Color base de cada estado para estilos en línea: variables `--color-table-*` de index.css. */
export const TABLE_STATUS_COLOR: Record<TableStatus, string> = {
  libre: "var(--color-table-libre)",
  decidiendo: "var(--color-table-decidiendo)",
  esperando: "var(--color-table-esperando)",
  servido: "var(--color-table-servido)",
  cuenta: "var(--color-table-cuenta)",
  limpiando: "var(--color-table-limpiando)",
  reservada: "var(--color-table-reservada)",
};

/** Estados con visita abierta, en los que la carta del cliente funciona (`OCCUPIED_STATUSES` del backend). */
export const OCCUPIED_STATUSES: ReadonlySet<TableStatus> = new Set([
  "decidiendo",
  "esperando",
  "servido",
  "cuenta",
]);

export const TABLE_STATUS_LABELS: Record<TableStatus, string> = {
  libre: "Libre",
  decidiendo: "Decidiendo",
  esperando: "Esperando",
  servido: "Servido",
  cuenta: "Cuenta",
  limpiando: "Limpiando",
  reservada: "Reservada",
};

export const TABLE_STATUS_ICONS: Record<TableStatus, LucideIcon> = {
  libre: Check,
  decidiendo: ClipboardList,
  esperando: Clock,
  servido: HandPlatter,
  cuenta: ReceiptEuro,
  limpiando: Sparkles,
  reservada: CalendarClock,
};

/** Clases Tailwind del punto de color (bg-table-*) */
export const TABLE_STATUS_DOT: Record<TableStatus, string> = {
  libre: "bg-table-libre",
  decidiendo: "bg-table-decidiendo",
  esperando: "bg-table-esperando",
  servido: "bg-table-servido",
  cuenta: "bg-table-cuenta",
  limpiando: "bg-table-limpiando",
  reservada: "bg-table-reservada",
};

export const ALL_TABLE_STATUSES: TableStatus[] = [
  "libre",
  "decidiendo",
  "esperando",
  "servido",
  "cuenta",
  "limpiando",
  "reservada",
];

const TIMED_STATUSES: ReadonlySet<TableStatus> = new Set([
  "decidiendo",
  "esperando",
  "servido",
  "cuenta",
  "limpiando",
]);

export function statusShowsElapsed(status: TableStatus): boolean {
  return TIMED_STATUSES.has(status);
}
