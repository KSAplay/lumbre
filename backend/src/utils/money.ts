/**
 * Redondea un importe en euros a céntimos.
 *
 * @returns Importe con dos decimales como máximo.
 */
export function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}
