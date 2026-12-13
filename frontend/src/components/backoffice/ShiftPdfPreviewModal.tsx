import { useEffect, useRef, useState } from "react";
import { Download, FileText } from "lucide-react";
import type { ShiftDetail } from "../../types/shift";
import { formatAppDateTime, useUse12HourClock } from "../../utils/dateTime";
import { buildShiftPdfBlob, shiftPdfFileName } from "../../utils/shiftExport";
import { LoadErrorState } from "../ui/LoadErrorState";
import { AdminDialog } from "./AdminDialog";

const DOWNLOAD_BUTTON =
  "inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-toast-red px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-toast-red/90 active:scale-[0.98] aria-disabled:pointer-events-none aria-disabled:opacity-40";

type ShiftPdfPreviewModalProps = {
  open: boolean;
  shift: ShiftDetail | null;
  onClose: () => void;
};

/** `url` es `null` cuando la generación del PDF ha fallado. */
type PdfPreview = {
  shiftId: string;
  url: string | null;
};

/**
 * Muestra el PDF de un cierre de turno embebido.
 * El documento se genera al abrir el modal. La descarga usa un nombre con la fecha de cierre.
 */
export const ShiftPdfPreviewModal = ({
  open,
  shift,
  onClose,
}: ShiftPdfPreviewModalProps) => {
  useUse12HourClock();
  const [preview, setPreview] = useState<PdfPreview | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open || !shift) return;

    /** Se genera en otra tarea para que el esqueleto de carga llegue a pintarse. */
    const timer = window.setTimeout(() => {
      try {
        const url = URL.createObjectURL(buildShiftPdfBlob(shift));
        if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = url;
        setPreview({ shiftId: shift.id, url });
      } catch {
        setPreview({ shiftId: shift.id, url: null });
      }
    }, 0);

    return () => window.clearTimeout(timer);
  }, [open, shift]);

  useEffect(
    () => () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    },
    [],
  );

  if (!shift) return null;

  const current = preview?.shiftId === shift.id ? preview : null;
  const pdfUrl = current?.url ?? null;

  return (
    <AdminDialog
      open={open}
      title="Vista previa del PDF"
      onClose={onClose}
      maxWidthClass="max-w-3xl"
      maxHeightClass="max-h-[94dvh]"
      footer={
        <a
          href={pdfUrl ?? undefined}
          download={shiftPdfFileName(shift)}
          aria-disabled={!pdfUrl}
          className={DOWNLOAD_BUTTON}
        >
          <Download className="size-4" />
          Descargar PDF
        </a>
      }
    >
      <div className="h-[min(76dvh,56rem)] min-h-80">
        {!current ? (
          <div
            role="status"
            aria-label="Generando PDF"
            className="h-full animate-pulse rounded-lg bg-canvas-muted"
          />
        ) : pdfUrl ? (
          <iframe
            title={`PDF del turno cerrado el ${formatAppDateTime(shift.endedAt)}`}
            src={`${pdfUrl}#view=Fit&navpanes=0&scrollbar=0`}
            className="h-full w-full rounded-lg border-0 bg-canvas-muted"
          />
        ) : (
          <LoadErrorState
            icon={FileText}
            title="No se pudo generar el PDF"
            description="Cierra esta ventana e inténtalo de nuevo."
          />
        )}
      </div>
    </AdminDialog>
  );
};
