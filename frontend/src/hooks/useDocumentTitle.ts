import { useEffect } from "react";

/**
 * Muestra en la pestaña del navegador el nombre de la vista activa, para
 * distinguir varias pestañas abiertas de la aplicación.
 *
 * Al desmontar la vista restaura el título anterior.
 *
 * @param section - Nombre de la vista que se muestra como título.
 */
export function useDocumentTitle(section: string): void {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = section;

    return () => {
      document.title = previousTitle;
    };
  }, [section]);
}
