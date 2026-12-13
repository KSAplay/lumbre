import { useEffect, useRef, useState, type AnimationEventHandler } from "react";
import { Delete, LogOut } from "lucide-react";
import { ApiError } from "../../config/api";
import { useEscapeDismiss } from "../../hooks/useEscapeDismiss";
import { useCenterModalMotion } from "../ui/useCenterModalMotion";
import { useToast } from "../ui/useToast";

const PIN_LENGTH = 4;
const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

type EndDayPinModalProps = {
  open: boolean;
  /** Cierra el día con el PIN introducido; rechaza si el servidor no lo admite. */
  onSubmit: (pin: string) => Promise<void>;
  onCancel: () => void;
};

type EndDayPinDialogProps = Omit<EndDayPinModalProps, "open"> & {
  entering: boolean;
  onAnimationEnd: AnimationEventHandler<HTMLDivElement>;
};

/**
 * Contenido del modal. Se monta con cada apertura, de modo que el PIN y el
 * estado de envío empiezan siempre vacíos.
 */
const EndDayPinDialog = ({
  entering,
  onAnimationEnd,
  onSubmit,
  onCancel,
}: EndDayPinDialogProps) => {
  const { showToast } = useToast();
  const [pin, setPin] = useState("");
  const [shake, setShake] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const pinRef = useRef("");

  /**
   * Envía el PIN completo. Un PIN incorrecto o un bloqueo por intentos dejan
   * el modal abierto con el campo vacío; cualquier otro fallo lo cierra.
   */
  const submitPin = async (fullPin: string) => {
    submittingRef.current = true;
    setSubmitting(true);
    try {
      await onSubmit(fullPin);
    } catch (error) {
      const serverUnreachable = error instanceof TypeError;
      const retryable =
        error instanceof ApiError &&
        (error.status === 403 || error.status === 429);

      showToast({
        message: serverUnreachable
          ? "No hay conexión con el servidor. Inténtalo más tarde."
          : error instanceof ApiError && error.status === 403
            ? "PIN incorrecto. Inténtalo de nuevo."
            : error instanceof Error
              ? error.message
              : "No se pudo finalizar el día.",
        tone: "terracotta",
        position: "top-center",
      });

      if (retryable || serverUnreachable) {
        setShake(true);
        window.setTimeout(() => {
          pinRef.current = "";
          setPin("");
          setShake(false);
        }, 420);
      } else {
        onCancel();
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  /** Añade un dígito y envía el PIN al completar los cuatro. */
  const appendDigit = (digit: string) => {
    if (submittingRef.current || pinRef.current.length >= PIN_LENGTH) return;
    const next = `${pinRef.current}${digit}`;
    pinRef.current = next;
    setPin(next);
    if (next.length === PIN_LENGTH) void submitPin(next);
  };

  /** Elimina el último dígito. */
  const deleteDigit = () => {
    if (submittingRef.current || pinRef.current.length === 0) return;
    pinRef.current = pinRef.current.slice(0, -1);
    setPin(pinRef.current);
  };

  /** Permite introducir el PIN con el teclado físico. */
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) appendDigit(e.key);
      else if (e.key === "Backspace") deleteDigit();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const keyClass =
    "flex size-14 cursor-pointer items-center justify-center rounded-full bg-canvas text-xl font-bold text-text-main shadow-sm transition-transform duration-150 ease-out active:scale-90 active:bg-terracotta-300 active:text-white active:shadow-none disabled:pointer-events-none disabled:opacity-60";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-5"
      role="presentation"
    >
      <button
        type="button"
        aria-label="Cerrar confirmación"
        className={`absolute inset-0 bg-text-main/45 ${
          entering ? "animate-admin-backdrop-in" : "animate-admin-backdrop-out"
        }`}
        onClick={onCancel}
      />

      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="end-day-title"
        aria-describedby="end-day-description"
        className={`relative z-10 w-full max-w-sm overflow-hidden rounded-[14px] bg-canvas-white shadow-lg ${
          entering ? "animate-admin-dialog-in" : "animate-admin-dialog-out"
        }`}
        onAnimationEnd={onAnimationEnd}
      >
        <div className="flex flex-col items-center px-6 pt-6 pb-5">
          <LogOut
            className="mb-3 size-8 text-terracotta-400"
            strokeWidth={2}
            aria-hidden
          />
          <h2
            id="end-day-title"
            className="text-center text-lg font-bold text-text-main"
          >
            ¿Finalizar el día?
          </h2>
          <p
            id="end-day-description"
            className="mt-2 text-center text-sm leading-relaxed text-text-muted"
          >
            Se cerrará el día del restaurante. Introduce tu PIN, o el de un
            administrador, para confirmar.
          </p>

          <div
            className={`my-6 flex items-center gap-3 ${
              shake ? "animate-pin-shake" : ""
            }`}
            role="status"
            aria-live="polite"
            aria-label={`${pin.length} de ${PIN_LENGTH} dígitos`}
          >
            {Array.from({ length: PIN_LENGTH }, (_, index) => (
              <div
                key={index}
                className="flex size-12 items-center justify-center rounded-full bg-canvas shadow-[inset_0_2px_5px_rgba(43,44,52,0.08),0_2px_6px_rgba(43,44,52,0.06)]"
              >
                {index < pin.length ? (
                  <span className="size-3 rounded-full bg-terracotta-300" />
                ) : null}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-x-4 gap-y-3">
            {DIGITS.map((digit) => (
              <button
                key={digit}
                type="button"
                disabled={submitting}
                aria-label={`Dígito ${digit}`}
                onClick={() => appendDigit(digit)}
                className={keyClass}
              >
                {digit}
              </button>
            ))}
            <span className="size-14" aria-hidden />
            <button
              type="button"
              disabled={submitting}
              aria-label="Dígito 0"
              onClick={() => appendDigit("0")}
              className={keyClass}
            >
              0
            </button>
            <button
              type="button"
              disabled={submitting || pin.length === 0}
              aria-label="Borrar"
              onClick={deleteDigit}
              className="flex size-14 cursor-pointer items-center justify-center text-terracotta-300 transition-transform active:scale-75 disabled:pointer-events-none disabled:text-text-muted disabled:opacity-40"
            >
              <Delete className="size-7" strokeWidth={2.25} />
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onCancel}
          className="flex w-full cursor-pointer items-center justify-center border-0 bg-terracotta-100 px-4 py-3.5 text-sm font-bold text-terracotta-400"
        >
          <span className="inline-block transition-transform active:scale-95">
            Cancelar
          </span>
        </button>
      </div>
    </div>
  );
};

/**
 * Modal que confirma el cierre del día con el PIN del recepcionista o de un administrador.
 *
 * El PIN se valida en el servidor al introducir el cuarto dígito. Un PIN
 * incorrecto sacude el campo y lo vacía; el resto de fallos cierran el modal.
 */
export const EndDayPinModal = ({
  open,
  onSubmit,
  onCancel,
}: EndDayPinModalProps) => {
  const { mounted, entering, handleAnimationEnd } = useCenterModalMotion(open);

  useEscapeDismiss(open, onCancel);

  if (!mounted) return null;

  return (
    <EndDayPinDialog
      entering={entering}
      onAnimationEnd={handleAnimationEnd}
      onSubmit={onSubmit}
      onCancel={onCancel}
    />
  );
};
