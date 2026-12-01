import type { LucideIcon } from "lucide-react";
import {
  CircleAlert,
  ClipboardClock,
  CookingPot,
  HandCoins,
  HandPlatter,
} from "lucide-react";

/**
 * Estados de pedido vistos por el cliente (historial / carta).
 * Unificado para reutilizar en camarero, cocina, etc.
 */
export type CustomerOrderStatus =
  | "por_confirmar"
  | "en_cocina"
  | "servido"
  | "pagado"
  | "cancelado";

export const CUSTOMER_ORDER_STATUS_LABELS: Record<CustomerOrderStatus, string> =
  {
    por_confirmar: "Por confirmar",
    en_cocina: "En cocina",
    servido: "Servido",
    pagado: "Pagado",
    cancelado: "Cancelado",
  };

export const CUSTOMER_ORDER_STATUS_ICONS: Record<
  CustomerOrderStatus,
  LucideIcon
> = {
  por_confirmar: ClipboardClock,
  en_cocina: CookingPot,
  servido: HandPlatter,
  pagado: HandCoins,
  cancelado: CircleAlert,
};

export const CUSTOMER_ORDER_STATUS_TEXT: Record<CustomerOrderStatus, string> = {
  por_confirmar: "text-status-pendiente",
  en_cocina: "text-status-preparando",
  servido: "text-status-listo",
  pagado: "text-table-cuenta",
  cancelado: "text-status-urgente",
};
