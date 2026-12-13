import { useEffect, useState } from "react";

/**
 * Indica si un tiempo de espera sigue en curso y repinta el componente cuando termina.
 *
 * @param retryAt - Marca de tiempo (ms) en que acaba la espera; `null` si no hay ninguna.
 * @returns `true` mientras `retryAt` esté en el futuro.
 */
export function useCooldown(retryAt: number | null): boolean {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (retryAt === null) return;
    const id = window.setTimeout(
      () => setNow(Date.now()),
      Math.max(0, retryAt - Date.now()),
    );
    return () => window.clearTimeout(id);
  }, [retryAt]);

  return retryAt !== null && retryAt > now;
}
