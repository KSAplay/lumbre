import { useSyncExternalStore } from "react";

/** Clave de localStorage con la última preferencia conocida ("12" o "24"). */
const CLOCK_STORAGE_KEY = "lumbre_clock_format";

/**
 * Lee la preferencia guardada en este dispositivo para pintar el formato
 * correcto antes de que responda el servidor.
 *
 * @returns `false` solo si se guardó el formato de 24 horas.
 */
const readCachedClock = (): boolean => {
  try {
    return localStorage.getItem(CLOCK_STORAGE_KEY) !== "24";
  } catch {
    return true;
  }
};

/** Formato vigente: `true` para 12 horas. La fuente de verdad es la BBDD. */
let use12HourClock = readCachedClock();
const clockListeners = new Set<() => void>();

/**
 * Fija el formato horario de toda la aplicación y avisa a los componentes
 * suscritos con {@link useUse12HourClock}.
 *
 * @param value - `true` para 12 horas, `false` para 24 horas.
 */
export const setUse12HourClock = (value: boolean) => {
  if (value === use12HourClock) return;
  use12HourClock = value;
  try {
    localStorage.setItem(CLOCK_STORAGE_KEY, value ? "12" : "24");
  } catch {
    /* sin almacenamiento disponible: solo se pierde la caché local */
  }
  for (const listener of clockListeners) listener();
};

/**
 * Suscribe el componente al formato horario para que se repinte al cambiar.
 *
 * @returns `true` si la hora se muestra en 12 horas.
 */
export const useUse12HourClock = () =>
  useSyncExternalStore(
    (listener) => {
      clockListeners.add(listener);
      return () => {
        clockListeners.delete(listener);
      };
    },
    () => use12HourClock,
  );

/**
 * Formatea una fecha a un formato de fecha global.
 * @param date - La fecha a formatear
 * @returns La fecha formateada
 */
export const formatAppDate = (date: Date) =>
  date.toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

/**
 * Formatea una fecha a un formato horario global.
 * @param date - La fecha a formatear
 * @param options - Las opciones de formateo (opcional) - showSeconds: indica si se deben mostrar los segundos
 * @returns La hora formateada (12 o 24 horas)
 */
export const formatAppTime = (
  date: Date,
  options: { showSeconds?: boolean } = {},
) => {
  const { showSeconds = false } = options;

  if (use12HourClock) {
    return date.toLocaleTimeString("es-ES", {
      hour: "numeric",
      minute: "2-digit",
      second: showSeconds ? "2-digit" : undefined,
      hour12: true,
    });
  }

  return date.toLocaleTimeString("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
    second: showSeconds ? "2-digit" : undefined,
    hour12: false,
  });
};

/**
 * Formatea fecha y hora cortas con el formato horario global.
 * @param date - La fecha a formatear
 * @returns La fecha (`dd/mm/aaaa`) y la hora con segundos, en 12 o 24 horas
 */
export const formatAppDateTime = (date: Date) =>
  `${date.toLocaleDateString("es-ES")}, ${formatAppTime(date, { showSeconds: true })}`;

/**
 * Formatea una hora almacenada en 24h ("HH:mm" o "H:mm") con el formato global.
 */
export const formatStoredTime = (hhmm: string) => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return hhmm;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (
    !Number.isFinite(hours) ||
    !Number.isFinite(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return hhmm;
  }

  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return formatAppTime(date);
};
