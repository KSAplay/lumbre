/**
 * Construye la dirección que abre la carta de una mesa en este mismo origen.
 *
 * El token del QR viaja en `?t=`; sin él, la carta rechaza los pedidos.
 *
 * @param tableNumber - Número visible de la mesa.
 * @param qrToken - Token de la mesa, si el plano lo ha enviado.
 */
export function buildTableMenuUrl(
  tableNumber: number,
  qrToken: string | undefined,
): string {
  const base = `${window.location.origin}/mesa/${tableNumber}`;
  return qrToken ? `${base}?t=${encodeURIComponent(qrToken)}` : base;
}
