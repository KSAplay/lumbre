import { Minus, Plus } from "lucide-react";

type GuestStepperProps = {
  count: number;
  max: number;
  disabled?: boolean;
  onAdd: () => void;
  onRemove: () => void;
};

/** Contador +/- horizontal con tamaño táctil; el mínimo es 1 comensal. */
export const GuestStepper = ({
  count,
  max,
  disabled,
  onAdd,
  onRemove,
}: GuestStepperProps) => {
  const atMin = count <= 1;
  const atMax = count >= max;

  return (
    <div className="flex h-14 overflow-hidden rounded-lg bg-canvas-muted">
      <button
        type="button"
        aria-label="Quitar comensal"
        disabled={disabled || atMin}
        onClick={onRemove}
        className="group flex h-full w-16 shrink-0 cursor-pointer items-center justify-center bg-terracotta-400 text-white disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Minus className="size-7 stroke-3 transition-transform group-active:scale-75" />
      </button>

      <div className="flex min-w-0 flex-1 items-center justify-center px-3">
        <span className="text-2xl font-black tabular-nums text-text-main">
          {count}
        </span>
      </div>

      <button
        type="button"
        aria-label="Añadir comensal"
        disabled={disabled || atMax}
        onClick={onAdd}
        className="group flex h-full w-16 shrink-0 cursor-pointer items-center justify-center bg-terracotta-300 text-white disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Plus className="size-7 stroke-3 transition-transform group-active:scale-75" />
      </button>
    </div>
  );
};
