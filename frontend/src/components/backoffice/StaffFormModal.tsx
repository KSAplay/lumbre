import { useEffect, useState } from "react";
import { User } from "lucide-react";
import { mediaUrl } from "../../config/api";
import { STAFF_ROLE_LABELS, STAFF_ROLE_OPTIONS } from "../../constants/staffRoles";
import type { StaffRole } from "../../services/authService";
import {
  createStaff,
  updateStaff,
  uploadStaffPhoto,
} from "../../services/staffService";
import type { StaffMember } from "../../types/staff";
import { AdminDialog } from "./AdminDialog";
import { AdminSelect } from "./AdminSelect";
import { ImageDropZone } from "./ImageDropZone";

type StaffFormModalProps = {
  open: boolean;
  staff: StaffMember | null;
  onClose: () => void;
  onSaved: () => void;
  onError: (message: string) => void;
};

const fieldClass =
  "w-full rounded-lg border-0 bg-canvas-muted px-3 py-2.5 text-sm text-text-main outline-none ring-1 ring-slate-50 focus:ring-2 focus:ring-terracotta-200";

/**
 * Modal para crear o editar un empleado.
 * El PIN de cocina no se pide: es el compartido de Configuración.
 */
export const StaffFormModal = ({
  open,
  staff,
  onClose,
  onSaved,
  onError,
}: StaffFormModalProps) => {
  const [name, setName] = useState("");
  const [role, setRole] = useState<StaffRole>("camarero");
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const formKey = open ? (staff?.id ?? "new") : "";
  const [appliedKey, setAppliedKey] = useState("");

  if (formKey && formKey !== appliedKey) {
    setAppliedKey(formKey);
    setName(staff?.name ?? "");
    setRole(staff?.role ?? "camarero");
    setPhone(staff?.phone ?? "");
    setPin("");
    setFile(null);
    setPreview(staff?.imageUrl ? mediaUrl(staff.imageUrl) : null);
  }

  if (!open && appliedKey) {
    setAppliedKey("");
  }

  const isKitchen = role === "cocina";
  const pinRequired = !isKitchen && (!staff || staff.role === "cocina");

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const handleSubmit = async () => {
    const trimmed = name.trim();
    const phoneDigits = phone.replace(/\D/g, "");
    if (!trimmed) {
      onError("El nombre es obligatorio.");
      return;
    }
    if (!/^[67]\d{8}$/.test(phoneDigits)) {
      onError("El teléfono debe tener 9 dígitos y empezar por 6 o 7.");
      return;
    }
    if (!isKitchen && pin && !/^\d{4}$/.test(pin)) {
      onError("El PIN debe tener 4 dígitos.");
      return;
    }
    if (pinRequired && !pin) {
      onError("Indica un PIN de 4 dígitos.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: trimmed,
        role,
        phone: phoneDigits,
        ...(!isKitchen && pin ? { pin } : {}),
      };
      const saved = staff
        ? await updateStaff(staff.id, payload)
        : await createStaff(payload);
      if (file) {
        await uploadStaffPhoto(saved.id, file);
      }
      onSaved();
      onClose();
    } catch (err) {
      onError(
        err instanceof Error ? err.message : "No se pudo guardar el empleado.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminDialog
      open={open}
      title={staff ? "Editar empleado" : "Nuevo empleado"}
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
            disabled={saving}
            onClick={() => void handleSubmit()}
            className="cursor-pointer rounded-lg bg-terracotta-400 px-4 py-2 text-sm font-bold text-white transition-transform active:scale-95 disabled:cursor-not-allowed disabled:bg-btn-disabled-bg disabled:text-btn-disabled-text"
          >
            {saving ? "Guardando…" : "Guardar"}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ImageDropZone
          previewUrl={preview}
          hint="Foto opcional. Si no hay, se usa un icono."
          shape="circle"
          emptyIcon={User}
          onFile={setFile}
        />
        <label className="flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold tracking-wide text-text-muted uppercase">
            Nombre
          </span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={fieldClass}
            maxLength={60}
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold tracking-wide text-text-muted uppercase">
              Teléfono
            </span>
            <input
              inputMode="numeric"
              maxLength={9}
              value={phone}
              onChange={(e) =>
                setPhone(e.target.value.replace(/\D/g, "").slice(0, 9))
              }
              placeholder="600000000"
              className={fieldClass}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold tracking-wide text-text-muted uppercase">
              Rol
            </span>
            <AdminSelect
              ariaLabel="Rol"
              value={role}
              onChange={(value) => setRole(value as StaffRole)}
              options={STAFF_ROLE_OPTIONS.map((option) => ({
                value: option,
                label: STAFF_ROLE_LABELS[option],
              }))}
            />
          </label>
        </div>
        {isKitchen ? (
          <p className="text-[11px] text-text-muted">
            Los cocineros usan el PIN compartido del monitor KDS. Se cambia en
            Configuración.
          </p>
        ) : (
          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold tracking-wide text-text-muted uppercase">
              PIN de 4 dígitos
            </span>
            <input
              inputMode="numeric"
              maxLength={4}
              value={pin}
              onChange={(e) =>
                setPin(e.target.value.replace(/\D/g, "").slice(0, 4))
              }
              placeholder={staff ? "Dejar vacío para no cambiar" : "0000"}
              className={fieldClass}
            />
            <span className="text-[11px] text-text-muted">
              PIN individual para acceder a su panel.
            </span>
          </label>
        )}
      </div>
    </AdminDialog>
  );
};
