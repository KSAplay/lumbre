import { useCallback, useSyncExternalStore } from "react";

/**
 * Indica si el viewport cumple una media query y se actualiza al cambiar.
 *
 * @param query - Media query CSS, p. ej. `(min-width: 768px)`.
 * @returns `true` mientras la media query coincide.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    [query],
  );

  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}
