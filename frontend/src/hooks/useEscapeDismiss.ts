import { useEffect, useRef } from "react";

type EscapeEntry = {
  /** Mayor cuanto más tarde se abrió la capa. */
  order: number;
  dismiss: () => void;
};

/** Capas abiertas. Gana la de `order` más alto, no el orden del efecto. */
const entries: EscapeEntry[] = [];
let listening = false;
let nextOrder = 0;

function topEntry(): EscapeEntry | null {
  let top: EscapeEntry | null = null;
  for (const entry of entries) {
    if (!top || entry.order > top.order) top = entry;
  }
  return top;
}

function onEscape(event: KeyboardEvent) {
  if (event.key !== "Escape" || event.repeat) return;
  const top = topEntry();
  if (!top) return;
  event.preventDefault();
  event.stopPropagation();
  top.dismiss();
}

function syncListener() {
  if (entries.length > 0 && !listening) {
    window.addEventListener("keydown", onEscape, true);
    listening = true;
    return;
  }
  if (entries.length === 0 && listening) {
    window.removeEventListener("keydown", onEscape, true);
    listening = false;
  }
}

/**
 * Cierra solo la capa superior al pulsar Escape.
 * Si hay varias abiertas, se retira la que se mostró más tarde: una confirmación
 * o un desplegable encima de un modal, antes que el modal.
 *
 * @param active - Si la capa está abierta. En la animación de salida debe ser false.
 * @param onDismiss - Cierre o cancelación de esta capa.
 */
export function useEscapeDismiss(active: boolean, onDismiss: () => void): void {
  const onDismissRef = useRef(onDismiss);
  const orderRef = useRef(0);
  const wasActiveRef = useRef(false);

  /** El orden se fija al abrirse: el render del padre ocurre antes que el del hijo. */
  if (active && !wasActiveRef.current) {
    nextOrder += 1;
    orderRef.current = nextOrder;
  }
  wasActiveRef.current = active;

  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    if (!active) return;

    const entry: EscapeEntry = {
      order: orderRef.current,
      dismiss: () => onDismissRef.current(),
    };
    entries.push(entry);
    syncListener();

    return () => {
      const index = entries.indexOf(entry);
      if (index !== -1) entries.splice(index, 1);
      syncListener();
    };
  }, [active]);
}
