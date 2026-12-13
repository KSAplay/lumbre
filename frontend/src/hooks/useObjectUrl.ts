import { useEffect, useMemo } from "react";

/**
 * Crea una URL temporal (`blob:`) para previsualizar un archivo local.
 *
 * La URL anterior se libera al cambiar de archivo o al desmontar el componente.
 *
 * @param file - Archivo elegido; `null` si no hay ninguno.
 * @returns URL lista para `<img src>`, o `null` sin archivo.
 */
export function useObjectUrl(file: Blob | null): string | null {
  const url = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);

  useEffect(() => {
    if (!url) return;
    return () => URL.revokeObjectURL(url);
  }, [url]);

  return url;
}
