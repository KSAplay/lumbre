import { useState } from "react";
import { Check } from "lucide-react";
import {
  CATEGORY_COLORS,
  CATEGORY_COLOR_STYLES,
  CATEGORY_NAME_MAX_LENGTH,
  DEFAULT_CATEGORY_COLOR,
  type CategoryColor,
} from "../../constants/categoryColors";
import { createCategory, updateCategory } from "../../services/menuAdminService";
import type { AdminCategory } from "../../types/admin";
import { AdminDialog } from "./AdminDialog";
import { Tag } from "../ui/Tag";

type CategoryFormModalProps = {
  open: boolean;
  /** Categoría que se edita; `null` para crear una nueva. */
  category: AdminCategory | null;
  onClose: () => void;
  onSaved: (category: AdminCategory) => void;
  onError: (message: string) => void;
};

const fieldClass =
  "w-full rounded-lg border-0 bg-canvas-muted px-3 py-2.5 text-sm text-text-main outline-none ring-1 ring-slate-50 focus:ring-2 focus:ring-terracotta-200";

/** Modal para crear o editar el nombre y el color de una categoría. */
export const CategoryFormModal = ({
  open,
  category,
  onClose,
  onSaved,
  onError,
}: CategoryFormModalProps) => {
  const [name, setName] = useState("");
  const [color, setColor] = useState<CategoryColor>(DEFAULT_CATEGORY_COLOR);
  const [saving, setSaving] = useState(false);
  const formKey = open ? (category?.id ?? "new") : "";
  const [appliedKey, setAppliedKey] = useState("");

  if (formKey && formKey !== appliedKey) {
    setAppliedKey(formKey);
    setName(category?.label ?? "");
    setColor(category?.color ?? DEFAULT_CATEGORY_COLOR);
  }

  if (!open && appliedKey) {
    setAppliedKey("");
  }

  const trimmedName = name.trim();

  const handleSubmit = async () => {
    if (!trimmedName) {
      onError("Escribe el nombre de la categoría.");
      return;
    }

    setSaving(true);
    try {
      const saved = category
        ? await updateCategory(category.id, { label: trimmedName, color })
        : await createCategory(trimmedName, color);
      onSaved(saved);
      onClose();
    } catch (err) {
      onError(
        err instanceof Error ? err.message : "No se pudo guardar la categoría.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminDialog
      open={open}
      title={category ? "Editar categoría" : "Añadir categoría"}
      maxWidthClass="max-w-md"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg bg-canvas-muted px-4 py-2 text-sm font-bold text-text-muted transition-transform active:scale-95"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving || !trimmedName}
            onClick={() => void handleSubmit()}
            className="cursor-pointer rounded-lg bg-terracotta-400 px-4 py-2 text-sm font-bold text-white transition-transform active:scale-95 disabled:cursor-not-allowed disabled:bg-btn-disabled-bg disabled:text-btn-disabled-text"
          >
            {saving ? "Guardando…" : "Guardar"}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="flex items-baseline justify-between text-[11px] font-semibold tracking-wide text-text-muted uppercase">
            Nombre
            <span className="tracking-normal normal-case tabular-nums">
              {name.length}/{CATEGORY_NAME_MAX_LENGTH}
            </span>
          </span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={fieldClass}
            maxLength={CATEGORY_NAME_MAX_LENGTH}
            autoFocus
          />
        </label>

        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold tracking-wide text-text-muted uppercase">
            Color
          </span>
          <div
            role="radiogroup"
            aria-label="Color de la categoría"
            className="grid grid-cols-2 gap-2"
          >
            {CATEGORY_COLORS.map((key) => {
              const style = CATEGORY_COLOR_STYLES[key];
              const selected = key === color;
              return (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setColor(key)}
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-full px-3 py-1.5 text-xs font-bold transition-transform active:scale-95 ${style.pill} ${
                    selected
                      ? "ring-2 ring-text-main ring-offset-2"
                      : "ring-1 ring-transparent"
                  }`}
                >
                  {style.label}
                  {selected && <Check className="size-4" strokeWidth={3} />}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold tracking-wide text-text-muted uppercase">
            Vista previa
          </span>
          <div>
            <Tag color={color}>{trimmedName || "Categoría"}</Tag>
          </div>
        </div>
      </div>
    </AdminDialog>
  );
};
