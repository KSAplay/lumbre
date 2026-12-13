import { useState, type AnimationEventHandler, type FormEvent } from "react";
import { CalendarClock } from "lucide-react";
import { useEscapeDismiss } from "../../hooks/useEscapeDismiss";
import { maxGuestsForShape } from "../../constants/floorPlan";
import type { TableNodeData } from "../../types/table";
import { formatTableLabel } from "../../utils/formatTableLabel";
import { useCenterModalMotion } from "../ui/useCenterModalMotion";
import { GuestStepper } from "./GuestStepper";

/** Longitud máxima del nombre; coincide con el límite que valida el backend. */
const GUEST_NAME_MAX = 40;

export type ReservationFormValues = {
  guestName: string;
  /** Hora de llegada en formato `HH:mm` de 24 horas. */
  time: string;
  guestCount: number;
};

type ReservationModalProps = {
  open: boolean;
  table: TableNodeData;
  busy?: boolean;
  onConfirm: (values: ReservationFormValues) => void;
  onCancel: () => void;
};

type ReservationFormProps = Omit<ReservationModalProps, "open"> & {
  entering: boolean;
  onAnimationEnd: AnimationEventHandler<HTMLDivElement>;
};

/**
 * Contenido del modal. Se monta solo mientras el modal está visible, de modo
 * que el formulario arranca limpio en cada apertura.
 */
const ReservationForm = ({
  table,
  busy,
  entering,
  onAnimationEnd,
  onConfirm,
  onCancel,
}: ReservationFormProps) => {
  const maxGuests = maxGuestsForShape(table.shape);
  const [guestName, setGuestName] = useState("");
  const [time, setTime] = useState("");
  const [guestCount, setGuestCount] = useState(() =>
    Math.min(
      maxGuests,
      table.guestCount > 0 ? table.guestCount : Math.min(2, table.capacity),
    ),
  );

  const trimmedName = guestName.trim();
  const canSubmit = trimmedName.length > 0 && time !== "" && !busy;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    onConfirm({ guestName: trimmedName, time, guestCount });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-5"
      role="presentation"
    >
      <button
        type="button"
        aria-label="Cerrar formulario de reserva"
        className={`absolute inset-0 bg-text-main/45 ${
          entering ? "animate-admin-backdrop-in" : "animate-admin-backdrop-out"
        }`}
        onClick={onCancel}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="reservation-modal-title"
        className={`relative z-10 w-full max-w-md overflow-hidden rounded-[14px] bg-canvas-white shadow-lg ${
          entering ? "animate-admin-dialog-in" : "animate-admin-dialog-out"
        }`}
        onAnimationEnd={onAnimationEnd}
      >
        <form onSubmit={handleSubmit}>
          <div className="flex flex-col gap-4 px-6 pt-6 pb-5 sm:px-8 sm:pt-7">
            <div className="flex flex-col items-center gap-3">
              <CalendarClock className="size-8 text-terracotta-400" />
              <h2
                id="reservation-modal-title"
                className="text-center text-lg font-bold text-text-main"
              >
                {`Reservar la ${formatTableLabel(table.number)}`}
              </h2>
            </div>

            <label className="flex flex-col gap-1.5 text-sm font-semibold text-text-main">
              Nombre de la reserva
              <input
                type="text"
                autoFocus
                required
                maxLength={GUEST_NAME_MAX}
                value={guestName}
                onChange={(event) => setGuestName(event.target.value)}
                placeholder="Ej. Familia García"
                className="rounded-lg bg-canvas-muted px-3 py-2.5 text-sm font-normal text-text-main outline-none ring-1 ring-transparent placeholder:text-text-muted focus:ring-terracotta-300"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-sm font-semibold text-text-main">
              Hora de llegada
              <input
                type="time"
                required
                value={time}
                onChange={(event) => setTime(event.target.value)}
                className="rounded-lg bg-canvas-muted px-3 py-2.5 text-sm font-normal text-text-main outline-none ring-1 ring-transparent focus:ring-terracotta-300"
              />
            </label>

            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold text-text-main">
                Comensales
              </span>
              <GuestStepper
                count={guestCount}
                max={maxGuests}
                disabled={busy}
                onAdd={() => setGuestCount((value) => value + 1)}
                onRemove={() => setGuestCount((value) => value - 1)}
              />
            </div>
          </div>

          <div className="flex">
            <button
              type="button"
              onClick={onCancel}
              className="flex flex-1 cursor-pointer items-center justify-center border-0 bg-terracotta-100 px-4 py-3.5 text-sm font-bold text-terracotta-400"
            >
              <span className="inline-block transition-transform active:scale-95">
                Cancelar
              </span>
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="flex flex-1 cursor-pointer items-center justify-center border-0 bg-terracotta-400 px-4 py-3.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span className="inline-block transition-transform active:scale-95">
                Reservar
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/**
 * Formulario modal para reservar una mesa libre. La mesa solo pasa a
 * «reservada» cuando el padre recibe `onConfirm`; al cancelar no cambia nada.
 */
export const ReservationModal = ({
  open,
  onCancel,
  ...rest
}: ReservationModalProps) => {
  const { mounted, entering, handleAnimationEnd } = useCenterModalMotion(open);

  useEscapeDismiss(open, onCancel);

  if (!mounted) return null;

  return (
    <ReservationForm
      {...rest}
      entering={entering}
      onAnimationEnd={handleAnimationEnd}
      onCancel={onCancel}
    />
  );
};
