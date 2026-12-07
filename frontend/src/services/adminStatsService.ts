import { apiRequest } from "../config/api";
import type { DaySummary, SalesRange, SalesSeries } from "../types/admin";

/**
 * Resumen económico y operativo del día en curso.
 *
 * @throws Error si falla la red.
 */
export async function getDaySummary(): Promise<DaySummary> {
  return apiRequest<DaySummary>("/admin/resumen");
}

/**
 * Serie diaria de cobros de los últimos `days` días, con los totales del
 * periodo anterior para compararlos.
 *
 * @throws Error si falla la red.
 */
export async function getSalesSeries(days: SalesRange): Promise<SalesSeries> {
  return apiRequest<SalesSeries>(`/admin/ventas?days=${days}`);
}
