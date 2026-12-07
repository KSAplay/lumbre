import { useLayoutEffect, useState, type RefObject } from "react";
import {
  FLOOR_MIN_SCALE,
  FLOOR_REF_HEIGHT_PX,
  FLOOR_REF_WIDTH_PX,
} from "../constants/floorPlan";

/**
 * Factor de escala con el que dibujar mesas y sillas según el tamaño real
 * del mapa. Las posiciones se guardan en porcentaje, así que en mapas
 * pequeños los elementos de tamaño fijo se solaparían.
 *
 * Observa el elemento y se recalcula al redimensionarlo.
 *
 * @param mapRef - Contenedor del plano.
 * @returns Valor entre `FLOOR_MIN_SCALE` y 1 (1 en pantallas grandes).
 */
export function useFloorScale(mapRef: RefObject<HTMLElement | null>): number {
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const element = mapRef.current;
    if (!element) return;

    const measure = () => {
      const next = Math.min(
        1,
        Math.max(
          FLOOR_MIN_SCALE,
          Math.min(
            element.clientWidth / FLOOR_REF_WIDTH_PX,
            element.clientHeight / FLOOR_REF_HEIGHT_PX,
          ),
        ),
      );
      setScale((prev) => (Math.abs(prev - next) < 0.01 ? prev : next));
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [mapRef]);

  return scale;
}
