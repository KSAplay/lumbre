import type { ReactNode } from "react";
import { categoryColorStyle } from "../../constants/categoryColors";

type TagProps = {
  /** Clave de la paleta de etiquetas; cualquier otro valor pinta la etiqueta gris. */
  color: string;
  children: ReactNode;
  className?: string;
};

/**
 * Etiqueta de color sin borde (categorías, estados, cifras). Los colores salen
 * de los tokens `--color-tag-*` de `index.css`.
 */
export const Tag = ({ color, children, className = "" }: TagProps) => (
  <span
    className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${categoryColorStyle(color).pill} ${className}`}
  >
    {children}
  </span>
);
