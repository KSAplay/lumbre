import { useEffect, useState } from "react";
import { Pencil, Plus, Trash2, User, Users } from "lucide-react";
import { ConfirmModal } from "../ui/ConfirmModal";
import { LoadErrorState } from "../ui/LoadErrorState";
import { getStaffSession, mediaUrl } from "../../config/api";
import {
  STAFF_ROLE_ICONS,
  STAFF_ROLE_LABELS,
} from "../../constants/staffRoles";
import {
  deleteStaff,
  listStaff,
  updateStaff,
} from "../../services/staffService";
import { SOCKET_EVENTS } from "../../services/socketEvents";
import { useSocketRefresh } from "../../hooks/useSocketRefresh";
import type { StaffMember } from "../../types/staff";
import { Tag } from "../ui/Tag";
import { StaffFormModal } from "./StaffFormModal";

/**
 * Gestión de personal: alta, edición, foto, desactivación y eliminación.
 */

/** Agrupa un móvil de 9 dígitos para leerlo en la tabla. */
function formatPhone(phone: string): string {
  if (!phone) return "";
  const digits = phone.replace(/\D/g, "");
  if (digits.length !== 9) return phone;
  return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
}

/** Fecha de alta, sin hora. */
function formatHiredOn(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("es-ES");
}
export const AdminStaffPanel = ({
  onFeedback,
}: {
  onFeedback: (message: string, tone: "green" | "red") => void;
}) => {
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StaffMember | null>(null);
  const [toToggle, setToToggle] = useState<StaffMember | null>(null);
  const [toDelete, setToDelete] = useState<StaffMember | null>(null);
  const currentStaffId = getStaffSession()?.id;

  /** Recarga el listado tras crear o editar un empleado. */
  const refreshStaff = async () => {
    try {
      const members = await listStaff();
      setStaff(members);
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;

    const loadStaff = async () => {
      try {
        const members = await listStaff();
        if (cancelled) return;
        setStaff(members);
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadStaff();
    return () => {
      cancelled = true;
    };
  }, []);

  useSocketRefresh([SOCKET_EVENTS.STAFF_UPDATED], () => {
    void refreshStaff();
  });

  const confirmToggle = async () => {
    if (!toToggle) return;
    const nextActive = !toToggle.active;
    try {
      const updated = await updateStaff(toToggle.id, { active: nextActive });
      setStaff((prev) =>
        prev.map((member) => (member.id === updated.id ? updated : member)),
      );
      onFeedback(
        nextActive
          ? `${updated.name} ha sido reactivado.`
          : `${updated.name} ya no puede iniciar sesión.`,
        "green",
      );
    } catch (err) {
      onFeedback(
        err instanceof Error
          ? err.message
          : "No se pudo actualizar el empleado.",
        "red",
      );
    } finally {
      setToToggle(null);
    }
  };

  /** Elimina al empleado; el servidor rechaza el borrado si tiene historial. */
  const confirmDelete = async () => {
    if (!toDelete) return;
    try {
      await deleteStaff(toDelete.id);
      setStaff((prev) => prev.filter((member) => member.id !== toDelete.id));
      onFeedback(`${toDelete.name} ha sido eliminado.`, "green");
    } catch (err) {
      onFeedback(
        err instanceof Error
          ? err.message
          : "No se pudo eliminar al empleado.",
        "red",
      );
    } finally {
      setToDelete(null);
    }
  };

  if (loading) {
    return (
      <div className="animate-pulse rounded-lg bg-canvas-white p-6 shadow-sm ring-1 ring-slate-50">
        <div className="h-8 w-40 rounded bg-canvas-muted" />
        <div className="mt-4 h-64 rounded bg-canvas-muted" />
      </div>
    );
  }

  if (error) {
    return (
      <LoadErrorState icon={Users} title="No se pudo cargar el personal" />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-text-main">Personal</h1>
          <p className="mt-1 text-sm text-text-muted">
            Empleados, roles y fecha de alta.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setModalOpen(true);
          }}
          className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-terracotta-400 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition-transform active:scale-95"
        >
          <Plus className="size-4" strokeWidth={2.4} />
          Nuevo empleado
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-auto rounded-lg bg-canvas-white shadow-sm ring-1 ring-slate-50">
        <table className="w-full min-w-180 text-left text-sm">
          <thead className="sticky top-0 bg-canvas-muted text-sm font-bold tracking-wide text-text-main uppercase">
            <tr className="border-b border-slate-50">
              <th className="px-4 py-3">Empleado</th>
              <th className="px-4 py-3">Rol</th>
              <th className="px-4 py-3">Teléfono</th>
              <th className="px-4 py-3">Alta</th>
              <th className="px-4 py-3">Estado</th>
              <th className="px-4 py-3 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {staff.map((member) => {
              const RoleIcon = STAFF_ROLE_ICONS[member.role];
              return (
                <tr
                  key={member.id}
                  className="border-b border-slate-50 transition-colors duration-200 last:border-b-0 hover:bg-canvas-muted"
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      {member.imageUrl ? (
                        <img
                          src={mediaUrl(member.imageUrl)}
                          alt=""
                          className="size-11 shrink-0 rounded-full object-cover"
                        />
                      ) : (
                        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-canvas-muted text-text-muted">
                          <User className="size-5" strokeWidth={2} />
                        </span>
                      )}
                      <span className="font-semibold text-text-main">
                        {member.name}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-text-main">
                      <RoleIcon
                        className="size-4 shrink-0 text-text-muted"
                        strokeWidth={2.2}
                        aria-hidden
                      />
                      {STAFF_ROLE_LABELS[member.role]}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-semibold text-text-main tabular-nums">
                    {formatPhone(member.phone)}
                  </td>
                  <td className="px-4 py-3 text-text-muted tabular-nums">
                    {formatHiredOn(member.createdAt)}
                  </td>
                  <td className="px-4 py-3">
                    <Tag color={member.active ? "green" : "none"}>
                      {member.active ? "Activo" : "Inactivo"}
                    </Tag>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setToToggle(member)}
                        className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition-transform active:scale-95 ${
                          member.active
                            ? "bg-terracotta-100 text-terracotta-400"
                            : "bg-toast-green-soft text-toast-green"
                        }`}
                      >
                        {member.active ? "Desactivar" : "Reactivar"}
                      </button>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          aria-label="Editar"
                          onClick={() => {
                            setEditing(member);
                            setModalOpen(true);
                          }}
                          className="flex size-9 cursor-pointer items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-toast-latte-soft hover:text-toast-latte"
                        >
                          <Pencil className="size-4" strokeWidth={2.2} />
                        </button>
                        <button
                          type="button"
                          aria-label="Eliminar"
                          title={
                            member.id === currentStaffId
                              ? "No puedes eliminar tu propia cuenta"
                              : undefined
                          }
                          disabled={member.id === currentStaffId}
                          onClick={() => setToDelete(member)}
                          className="flex size-9 cursor-pointer items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-toast-red-soft hover:text-toast-red disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-text-muted"
                        >
                          <Trash2 className="size-4" strokeWidth={2.2} />
                        </button>
                      </div>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <StaffFormModal
        open={modalOpen}
        staff={editing}
        onClose={() => setModalOpen(false)}
        onSaved={() => {
          void refreshStaff();
          onFeedback(
            editing ? "Empleado actualizado." : "Empleado creado.",
            "green",
          );
        }}
        onError={(message) => onFeedback(message, "red")}
      />

      <ConfirmModal
        open={Boolean(toToggle)}
        tone="terracotta"
        title={
          toToggle?.active
            ? `¿Desactivar a ${toToggle.name}?`
            : `¿Reactivar a ${toToggle?.name ?? ""}?`
        }
        description={
          toToggle?.active
            ? "Dejará de poder iniciar sesión con su PIN. No se elimina del historial."
            : "Volverá a poder acceder a su panel con el PIN asignado."
        }
        confirmLabel={toToggle?.active ? "Desactivar" : "Reactivar"}
        cancelLabel="Cancelar"
        onCancel={() => setToToggle(null)}
        onConfirm={() => void confirmToggle()}
      />

      <ConfirmModal
        open={Boolean(toDelete)}
        tone="terracotta"
        icon={<Trash2 className="size-8" strokeWidth={2} />}
        title={`¿Eliminar a ${toDelete?.name ?? ""}?`}
        description="Se borrará de forma definitiva. Solo es posible si aún no ha cerrado días ni cobrado mesas; si ya tiene actividad, desactívalo."
        confirmLabel="Eliminar"
        cancelLabel="Cancelar"
        onCancel={() => setToDelete(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
};
