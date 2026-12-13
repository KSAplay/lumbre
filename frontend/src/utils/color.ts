/**
 * Parsea hexadecimal a { r, g, b }
 * @param hex - El color en formato hexadecimal
 * @returns El color en formato { r: number, g: number, b: number }
 */
export function parseHex(hex: string): { r: number; g: number; b: number } | null {
  const raw = hex.trim().replace("#", "");
  if (/^[0-9a-fA-F]{3}$/.test(raw)) {
    return {
      r: parseInt(raw[0]! + raw[0]!, 16),
      g: parseInt(raw[1]! + raw[1]!, 16),
      b: parseInt(raw[2]! + raw[2]!, 16),
    };
  }
  if (/^[0-9a-fA-F]{6}$/.test(raw)) {
    return {
      r: parseInt(raw.slice(0, 2), 16),
      g: parseInt(raw.slice(2, 4), 16),
      b: parseInt(raw.slice(4, 6), 16),
    };
  }
  return null;
}

/**
 * Oscurece un color CSS mezclándolo con negro mediante `color-mix`.
 * Admite cualquier valor CSS, incluidas las variables del tema (`var(--color-*)`).
 *
 * @param color - Color CSS de partida.
 * @param amount - Proporción de negro entre 0 y 1 (0.25 = 25 % más oscuro); por defecto 0.25.
 * @returns Expresión `color-mix(...)` para usar en estilos en línea.
 */
export function darkenColor(color: string, amount = 0.25): string {
  const percent = Math.round(Math.max(0, Math.min(1, amount)) * 100);
  return `color-mix(in srgb, ${color}, black ${percent}%)`;
}
