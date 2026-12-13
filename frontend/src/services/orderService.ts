import type { Category, Dish } from "../types/menu";
import type { CustomerOrderStatus } from "../constants/orderStatus";
import type { TableStatus } from "../types/table";
import { apiRequest } from "../config/api";

export type TableAccess = {
  available: boolean;
  status: TableStatus;
  /** Fecha ISO a partir de la cual se puede volver a pedir ayuda; `null` si ya se puede. */
  helpRetryAt: string | null;
  /** Fecha ISO a partir de la cual se puede volver a pedir la cuenta; `null` si ya se puede. */
  billRetryAt: string | null;
};

export type MenuResponse = {
  categories: Category[];
  dishes: Dish[];
};

/** Respuesta de un aviso de ayuda o de una petición de cuenta. */
export type TableRequestResponse = {
  ok: boolean;
  message: string;
  /** Fecha ISO a partir de la cual la mesa podrá repetir la petición. */
  retryAt: string;
};

export type OrderLinePayload = {
  dishId: number;
  name: string;
  quantity: number;
  price: number;
};

export type SendRoundBody = {
  tableLabel: string;
  note?: string;
  items: OrderLinePayload[];
};

export type SendRoundResponse = {
  ok: boolean;
  id: string;
  number: number;
  status: CustomerOrderStatus;
  message: string;
};

/** Ronda hidratada para el historial del cliente */
export type TableRound = {
  id: string;
  number: number;
  tableId: string;
  tableLabel: string;
  tableNumber: number;
  status: CustomerOrderStatus;
  sentAt: Date;
  note?: string;
  items: OrderLinePayload[];
};

type RoundApi = {
  id: string;
  number: number;
  tableId: string;
  tableLabel: string;
  tableNumber: number;
  status: CustomerOrderStatus;
  sentAt: string;
  note?: string;
  items: OrderLinePayload[];
};

/** Token del QR de la mesa que se envía en las llamadas del cliente. */
let tableToken = "";

/**
 * Guarda el token que trae el QR de la mesa (`?t=` de la URL).
 * Las llamadas de este servicio lo envían en la cabecera `x-mesa-token`.
 *
 * @param token - Token leído de la URL; cadena vacía si no hay.
 */
export function setTableToken(token: string): void {
  tableToken = token;
}

/** Cabeceras con el token del QR, para las llamadas del cliente. */
function tableHeaders(): HeadersInit {
  return tableToken ? { "x-mesa-token": tableToken } : {};
}

/**
 * Consulta si la carta de la mesa está habilitada.
 *
 * Solo lo está mientras la mesa tiene una visita abierta.
 *
 * @param tableId - Parámetro de la URL `/mesa/:tableId`.
 * @throws ApiError con estado 403 si el QR no trae un token válido para la mesa.
 * @throws Error si la mesa no existe o el servidor no responde.
 */
export async function getTableAccess(tableId: string): Promise<TableAccess> {
  return apiRequest<TableAccess>(
    `/mesas/${encodeURIComponent(tableId)}/acceso`,
    { headers: tableHeaders() },
  );
}

/** Obtiene la carta (categorías + platos). */
export async function getMenu(): Promise<MenuResponse> {
  return apiRequest<MenuResponse>("/menu");
}

/**
 * Filtra los platos que se pueden mostrar y pedir: disponibles y dentro de una
 * categoría activa. Los platos «Sin categoría» quedan fuera de la carta.
 */
export function orderableDishes(menu: MenuResponse): Dish[] {
  const activeCategories = new Set(menu.categories.map((c) => c.id));
  return menu.dishes.filter(
    (dish) => dish.isAvailable && activeCategories.has(dish.category),
  );
}

/**
 * Obtiene las rondas de la visita actual de una mesa.
 *
 * @param tableId - Parámetro de la URL `/mesa/:tableId` (número visible o `_id` del plano).
 * @returns Rondas ordenadas de más antigua a más reciente.
 */
export async function getTableRounds(tableId: string): Promise<TableRound[]> {
  if (!tableId) return [];

  const data = await apiRequest<{ rounds: RoundApi[] }>(
    `/rondas?mesa=${encodeURIComponent(tableId)}`,
    { headers: tableHeaders() },
  );

  return data.rounds
    .map((round) => ({
      id: round.id,
      number: round.number,
      tableId: round.tableId,
      tableLabel: round.tableLabel,
      tableNumber: round.tableNumber,
      status: round.status,
      sentAt: new Date(round.sentAt),
      note: round.note,
      items: round.items.map(({ dishId, name, quantity, price }) => ({
        dishId,
        name,
        quantity,
        price,
      })),
    }))
    .sort((a, b) => a.sentAt.getTime() - b.sentAt.getTime());
}

/**
 * Avisa al equipo de sala desde la mesa.
 *
 * @throws Error si la mesa ya avisó hace menos de 5 minutos o falla la red.
 */
export async function requestTableHelp(
  tableId: string,
): Promise<TableRequestResponse> {
  return apiRequest<TableRequestResponse>(`/mesas/${tableId}/ayuda`, {
    method: "POST",
    headers: tableHeaders(),
  });
}

/** Envía una ronda de pedido (varios platos) a confirmar. */
export async function sendOrderRound(
  tableId: string,
  body: SendRoundBody,
): Promise<SendRoundResponse> {
  return apiRequest<SendRoundResponse>(`/mesas/${tableId}/rondas`, {
    method: "POST",
    headers: tableHeaders(),
    body: JSON.stringify(body),
  });
}

/**
 * Solicita la cuenta de la mesa.
 *
 * @throws Error si la mesa ya la pidió hace menos de 5 minutos o falla la red.
 */
export async function requestTableBill(
  tableId: string,
): Promise<TableRequestResponse> {
  return apiRequest<TableRequestResponse>(`/mesas/${tableId}/cuenta`, {
    method: "POST",
    headers: tableHeaders(),
  });
}
