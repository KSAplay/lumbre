import { useEffect, useRef, useState } from "react";
import { Download, QrCode } from "lucide-react";
import { buildTableQrPdf } from "../../utils/tableQrPdf";
import { formatTableLabel } from "../../utils/formatTableLabel";
import { AdminDialog } from "../backoffice/AdminDialog";
import { LoadErrorState } from "../ui/LoadErrorState";

type TableQrModalProps = {
  open: boolean;
  tableNumber: number;
  onClose: () => void;
};

/** `url` es `null` cuando la generación del PDF ha fallado. */
type QrPdfResult = {
  tableNumber: number;
  url: string | null;
};

const DOWNLOAD_BUTTON =
  "flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-cacao-300 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-cacao-400 active:scale-[0.98] aria-disabled:pointer-events-none aria-disabled:opacity-40";

/**
 * Dirección que abre el QR de una mesa: la carta del cliente en este mismo origen.
 */
function buildTableMenuUrl(tableNumber: number): string {
  return `${window.location.origin}/mesa/${tableNumber}`;
}

/**
 * Muestra la tarjeta QR de una mesa en PDF y permite descargarla.
 * El PDF se genera cada vez que se abre el modal.
 */
export const TableQrModal = ({
  open,
  tableNumber,
  onClose,
}: TableQrModalProps) => {
  const [result, setResult] = useState<QrPdfResult | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    buildTableQrPdf(tableNumber, buildTableMenuUrl(tableNumber))
      .then((blob) => {
        if (cancelled) return;
        if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
        const url = URL.createObjectURL(blob);
        objectUrlRef.current = url;
        setResult({ tableNumber, url });
      })
      .catch(() => {
        if (!cancelled) setResult({ tableNumber, url: null });
      });

    return () => {
      cancelled = true;
    };
  }, [open, tableNumber]);

  useEffect(
    () => () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    },
    [],
  );

  const current = result?.tableNumber === tableNumber ? result : null;
  const pdfUrl = current?.url ?? null;
  const label = formatTableLabel(tableNumber);

  return (
    <AdminDialog
      open={open}
      title={`Código QR · ${label}`}
      onClose={onClose}
      maxWidthClass="max-w-3xl"
      maxHeightClass="max-h-[94dvh]"
      footer={
        <a
          href={pdfUrl ?? undefined}
          download={`lumbre-qr-mesa-${String(tableNumber).padStart(2, "0")}.pdf`}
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
            aria-label="Generando QR"
            className="h-full animate-pulse rounded-lg bg-canvas-muted"
          />
        ) : pdfUrl ? (
          <iframe
            title={`Tarjeta QR de la ${label}`}
            src={`${pdfUrl}#view=Fit&navpanes=0&scrollbar=0`}
            className="h-full w-full rounded-lg border-0 bg-canvas-muted"
          />
        ) : (
          <LoadErrorState
            icon={QrCode}
            title="No se pudo generar el QR"
            description="Cierra esta ventana e inténtalo de nuevo."
          />
        )}
      </div>
    </AdminDialog>
  );
};
