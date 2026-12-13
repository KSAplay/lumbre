import { useCallback, useEffect } from "react";
import { useSocketRefresh } from "../../hooks/useSocketRefresh";
import { getPublicSettings } from "../../services/settingsService";
import { SOCKET_EVENTS } from "../../services/socketEvents";
import { setUse12HourClock } from "../../utils/dateTime";

/** Intervalo de la recarga de respaldo para pantallas sin socket (login). */
const FALLBACK_POLL_MS = 30_000;

/**
 * Carga el formato horario guardado en la BBDD al abrir la app y lo mantiene
 * al día cuando el backoffice lo cambia. No pinta nada.
 *
 * Las pantallas con socket reciben `settings:updated`. Como el login no abre
 * socket, también se recarga al volver a la pestaña y cada
 * {@link FALLBACK_POLL_MS} ms mientras está visible.
 */
export const ClockFormatSync = () => {
  const load = useCallback(async () => {
    try {
      const settings = await getPublicSettings();
      setUse12HourClock(settings.use12HourClock);
    } catch {
      /* se conserva el último formato conocido */
    }
  }, []);

  useEffect(() => {
    void load();

    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    const id = window.setInterval(onVisible, FALLBACK_POLL_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  useSocketRefresh([SOCKET_EVENTS.SETTINGS_UPDATED], () => {
    void load();
  });

  return null;
};
