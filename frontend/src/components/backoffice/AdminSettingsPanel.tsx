import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Settings, Trash2 } from "lucide-react";
import { ConfirmModal } from "../ui/ConfirmModal";
import { LoadErrorState } from "../ui/LoadErrorState";
import { CategoryFormModal } from "./CategoryFormModal";
import { Tag } from "../ui/Tag";
import {
  deleteCategory,
  listAdminCategories,
  updateCategory,
} from "../../services/menuAdminService";
import { getSettings, updateSettings } from "../../services/settingsService";
import { setKitchenPin } from "../../services/staffService";
import { SOCKET_EVENTS } from "../../services/socketEvents";
import { useSocketRefresh } from "../../hooks/useSocketRefresh";
import type { AdminCategory } from "../../types/admin";
import { setUse12HourClock } from "../../utils/dateTime";

const CLOCK_OPTIONS = [
  { value: true, label: "12 horas", example: "9:41 p. m." },
  { value: false, label: "24 horas", example: "21:41" },
] as const;

const fieldClass =
  "w-full rounded-lg border-0 bg-canvas-muted px-3 py-2.5 text-sm text-text-main outline-none ring-1 ring-slate-50 focus:ring-2 focus:ring-terracotta-200";

/**
 * Ajustes generales: nombre del restaurante, formato de hora, PIN de cocina
 * y categorías.
 */
export const AdminSettingsPanel = ({
  onFeedback,
}: {
  onFeedback: (message: string, tone: "green" | "red") => void;
}) => {
  const [restaurantName, setRestaurantName] = useState("");
  const [kitchenPin, setKitchenPinValue] = useState("");
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<AdminCategory | null>(
    null,
  );
  const [categoryToDelete, setCategoryToDelete] =
    useState<AdminCategory | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [use12Hour, setUse12Hour] = useState(true);
  const [savingName, setSavingName] = useState(false);
  const [savingClock, setSavingClock] = useState(false);
  const [savingPin, setSavingPin] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const [settings, cats] = await Promise.all([
          getSettings(),
          listAdminCategories(),
        ]);
        if (cancelled) return;
        setRestaurantName(settings.restaurantName);
        setUse12Hour(settings.use12HourClock);
        setCategories(cats);
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshCategories = useCallback(async () => {
    try {
      setCategories(await listAdminCategories());
    } catch {
      /* el siguiente evento reintenta */
    }
  }, []);

  const refreshSettings = useCallback(async () => {
    try {
      const settings = await getSettings();
      setRestaurantName(settings.restaurantName);
      setUse12Hour(settings.use12HourClock);
    } catch {
      /* el siguiente evento reintenta */
    }
  }, []);

  useSocketRefresh([SOCKET_EVENTS.MENU_UPDATED], () => {
    void refreshCategories();
  });
  useSocketRefresh([SOCKET_EVENTS.SETTINGS_UPDATED], () => {
    void refreshSettings();
  });

  const saveName = async () => {
    const name = restaurantName.trim();
    if (!name) {
      onFeedback("El nombre no puede estar vacío.", "red");
      return;
    }
    setSavingName(true);
    try {
      const saved = await updateSettings({ restaurantName: name });
      setRestaurantName(saved.restaurantName);
      onFeedback("Nombre del restaurante actualizado.", "green");
    } catch (err) {
      onFeedback(
        err instanceof Error ? err.message : "No se pudo guardar el nombre.",
        "red",
      );
    } finally {
      setSavingName(false);
    }
  };

  const saveClock = async () => {
    setSavingClock(true);
    try {
      const saved = await updateSettings({ use12HourClock: use12Hour });
      setUse12Hour(saved.use12HourClock);
      setUse12HourClock(saved.use12HourClock);
      onFeedback("Formato de hora actualizado.", "green");
    } catch (err) {
      onFeedback(
        err instanceof Error
          ? err.message
          : "No se pudo guardar el formato de hora.",
        "red",
      );
    } finally {
      setSavingClock(false);
    }
  };

  const saveKitchenPin = async () => {
    if (!/^\d{4}$/.test(kitchenPin)) {
      onFeedback("El PIN de cocina debe tener 4 dígitos.", "red");
      return;
    }
    setSavingPin(true);
    try {
      await setKitchenPin(kitchenPin);
      setKitchenPinValue("");
      onFeedback("PIN de cocina actualizado.", "green");
    } catch (err) {
      onFeedback(
        err instanceof Error ? err.message : "No se pudo cambiar el PIN.",
        "red",
      );
    } finally {
      setSavingPin(false);
    }
  };

  const confirmDeleteCategory = async () => {
    const category = categoryToDelete;
    setCategoryToDelete(null);
    if (!category) return;
    try {
      await deleteCategory(category.id);
      setCategories((prev) => prev.filter((item) => item.id !== category.id));
      onFeedback(`Categoría ${category.label} eliminada.`, "green");
    } catch (err) {
      onFeedback(
        err instanceof Error ? err.message : "No se pudo eliminar la categoría.",
        "red",
      );
    }
  };

  const toggleCategory = async (category: AdminCategory) => {
    try {
      const updated = await updateCategory(category.id, {
        active: !category.active,
      });
      setCategories((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
    } catch (err) {
      onFeedback(
        err instanceof Error ? err.message : "No se pudo actualizar la categoría.",
        "red",
      );
    }
  };

  if (loading) {
    return (
      <div className="animate-pulse space-y-4">
        <div className="h-40 rounded-lg bg-canvas-white ring-1 ring-slate-50" />
        <div className="h-40 rounded-lg bg-canvas-white ring-1 ring-slate-50" />
      </div>
    );
  }

  if (error) {
    return (
      <LoadErrorState icon={Settings} title="No se pudo cargar la configuración" />
    );
  }

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <header>
        <h1 className="text-xl font-bold text-text-main">Configuración</h1>
        <p className="mt-1 text-sm text-text-muted">
          Datos generales del restaurante y de la carta.
        </p>
      </header>

      <section className="rounded-lg bg-canvas-white p-5 shadow-sm ring-1 ring-slate-50">
        <h2 className="text-sm font-bold text-text-main">Restaurante</h2>
        <label className="mt-3 flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold tracking-wide text-text-muted uppercase">
            Nombre
          </span>
          <input
            value={restaurantName}
            onChange={(e) => setRestaurantName(e.target.value)}
            className={fieldClass}
            maxLength={60}
          />
        </label>
        <button
          type="button"
          disabled={savingName}
          onClick={() => void saveName()}
          className="mt-3 cursor-pointer rounded-lg bg-terracotta-400 px-4 py-2 text-sm font-bold text-white transition-transform active:scale-95 disabled:opacity-50"
        >
          Guardar nombre
        </button>
      </section>

      <section className="rounded-lg bg-canvas-white p-5 shadow-sm ring-1 ring-slate-50">
        <h2 className="text-sm font-bold text-text-main">Formato de hora</h2>
        <p className="mt-1 text-sm text-text-muted">
          Se aplica a todas las pantallas: relojes, pedidos, avisos y reservas.
        </p>
        <div
          role="radiogroup"
          aria-label="Formato de hora"
          className="mt-3 grid grid-cols-2 gap-2"
        >
          {CLOCK_OPTIONS.map((option) => {
            const selected = use12Hour === option.value;
            return (
              <button
                key={option.label}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setUse12Hour(option.value)}
                className={`cursor-pointer rounded-lg px-3 py-2.5 text-left transition-transform active:scale-95 ${
                  selected
                    ? "bg-terracotta-100 ring-2 ring-terracotta-400"
                    : "bg-canvas-muted ring-1 ring-slate-50"
                }`}
              >
                <span className="block text-sm font-bold text-text-main">
                  {option.label}
                </span>
                <span className="block text-xs text-text-muted tabular-nums">
                  {option.example}
                </span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          disabled={savingClock}
          onClick={() => void saveClock()}
          className="mt-3 cursor-pointer rounded-lg bg-terracotta-400 px-4 py-2 text-sm font-bold text-white transition-transform active:scale-95 disabled:opacity-50"
        >
          Guardar formato
        </button>
      </section>

      <section className="rounded-lg bg-canvas-white p-5 shadow-sm ring-1 ring-slate-50">
        <h2 className="text-sm font-bold text-text-main">PIN de cocina</h2>
        <p className="mt-1 text-sm text-text-muted">
          PIN compartido del monitor KDS. Cualquier cocinero inicia el día con
          el mismo código.
        </p>
        <label className="mt-3 flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold tracking-wide text-text-muted uppercase">
            Nuevo PIN
          </span>
          <input
            inputMode="numeric"
            maxLength={4}
            value={kitchenPin}
            onChange={(e) =>
              setKitchenPinValue(e.target.value.replace(/\D/g, "").slice(0, 4))
            }
            placeholder="••••"
            className={fieldClass}
          />
        </label>
        <button
          type="button"
          disabled={savingPin}
          onClick={() => void saveKitchenPin()}
          className="mt-3 cursor-pointer rounded-lg bg-cacao-300 px-4 py-2 text-sm font-bold text-white transition-transform active:scale-95 disabled:opacity-50"
        >
          Actualizar PIN
        </button>
      </section>

      <section className="rounded-lg bg-canvas-white p-5 shadow-sm ring-1 ring-slate-50">
        <h2 className="text-sm font-bold text-text-main">Categorías de carta</h2>
        <ul className="mt-3 divide-y divide-slate-50">
          {categories.map((category) => (
            <li
              key={category.id}
              className="flex items-center justify-between gap-3 py-2.5"
            >
              <div className="flex min-w-0 items-center gap-2">
                <Tag color={category.color}>{category.label}</Tag>
                <span className="text-xs text-text-muted tabular-nums">
                  {category.dishCount === 1
                    ? "1 plato"
                    : `${category.dishCount} platos`}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => void toggleCategory(category)}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition-transform active:scale-95 ${
                    category.active
                      ? "bg-toast-green-soft text-toast-green"
                      : "bg-canvas-muted text-text-muted"
                  }`}
                >
                  {category.active ? "Activa" : "Oculta"}
                </button>
                <button
                  type="button"
                  aria-label={`Editar ${category.label}`}
                  onClick={() => {
                    setEditingCategory(category);
                    setCategoryModalOpen(true);
                  }}
                  className="flex size-8 cursor-pointer items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-canvas-muted hover:text-text-main"
                >
                  <Pencil className="size-4" strokeWidth={2.2} />
                </button>
                <button
                  type="button"
                  aria-label={`Eliminar ${category.label}`}
                  title={
                    category.dishCount > 0
                      ? "Mueve o elimina sus platos para poder borrarla"
                      : "Eliminar categoría"
                  }
                  disabled={category.dishCount > 0}
                  onClick={() => setCategoryToDelete(category)}
                  className="flex size-8 cursor-pointer items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-toast-red-soft hover:text-toast-red disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-text-muted"
                >
                  <Trash2 className="size-4" strokeWidth={2.2} />
                </button>
              </div>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => {
            setEditingCategory(null);
            setCategoryModalOpen(true);
          }}
          className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-terracotta-400 px-4 py-2 text-sm font-bold text-white transition-transform active:scale-95"
        >
          <Plus className="size-4" strokeWidth={2.4} />
          Añadir categoría
        </button>
      </section>

      <CategoryFormModal
        open={categoryModalOpen}
        category={editingCategory}
        onClose={() => setCategoryModalOpen(false)}
        onSaved={() => {
          void refreshCategories();
          onFeedback(
            editingCategory ? "Categoría actualizada." : "Categoría creada.",
            "green",
          );
        }}
        onError={(message) => onFeedback(message, "red")}
      />

      <ConfirmModal
        open={categoryToDelete !== null}
        tone="terracotta"
        icon={<Trash2 className="size-8" strokeWidth={2} />}
        title={`¿Eliminar ${categoryToDelete?.label ?? "la categoría"}?`}
        description="La categoría está vacía y se borrará de la carta. No se puede deshacer."
        confirmLabel="Eliminar"
        cancelLabel="Cancelar"
        onCancel={() => setCategoryToDelete(null)}
        onConfirm={() => void confirmDeleteCategory()}
      />
    </div>
  );
};
