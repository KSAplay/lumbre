import { useEffect, useRef, useState } from "react";
import { ConciergeBell, ReceiptEuro, X } from "lucide-react";
import {
  CUSTOMER_ORDER_STATUS_ICONS,
  CUSTOMER_ORDER_STATUS_LABELS,
  CUSTOMER_ORDER_STATUS_TEXT,
  type CustomerOrderStatus,
} from "../../constants/orderStatus";
import { ApiError } from "../../config/api";
import { useCooldown } from "../../hooks/useCooldown";
import { requestTableBill } from "../../services/orderService";
import { formatAppTime, useUse12HourClock } from "../../utils/dateTime";
import { ConfirmModal } from "../ui/ConfirmModal";
import { useCenterModalMotion } from "../ui/useCenterModalMotion";
import { useToast } from "../ui/useToast";
import { useEscapeDismiss } from "../../hooks/useEscapeDismiss";
import type { CartLine } from "./CartSheet";

export type SentOrder = {
  id: string;
  number: number;
  sentAt: Date;
  status: CustomerOrderStatus;
  items: CartLine[];
  note?: string;
};

type OrdersHistorySheetProps = {
  open: boolean;
  onClose: () => void;
  orders: SentOrder[];
  tableId: string;
  /** Marca de tiempo (ms) hasta la que no se puede volver a pedir la cuenta; `null` si ya se puede. */
  billRetryAt: number | null;
  /** Se llama con la nueva marca de tiempo cuando el servidor acepta la petición. */
  onBillRequested: (retryAt: number) => void;
  registerBackHandler?: (handler: (() => boolean) | null) => void;
};

const formatPrice = (price: number) =>
  price.toLocaleString("es-ES", {
    style: "currency",
    currency: "EUR",
  });

export const OrdersHistorySheet = ({
  open,
  onClose,
  orders,
  tableId,
  billRetryAt,
  onBillRequested,
  registerBackHandler,
}: OrdersHistorySheetProps) => {
  useUse12HourClock();
  const { showToast } = useToast();
  const { mounted, entering, handleAnimationEnd } = useCenterModalMotion(open);
  const [confirmBillOpen, setConfirmBillOpen] = useState(false);
  const billRequested = useCooldown(billRetryAt);
  const [billLoading, setBillLoading] = useState(false);

  const totalAcumulado = orders.reduce(
    (sum, order) =>
      sum +
      order.items.reduce(
        (lineSum, item) => lineSum + item.price * item.quantity,
        0,
      ),
    0,
  );

  const allServed =
    orders.length > 0 && orders.every((order) => order.status === "servido");
  const canRequestBill = allServed && !billRequested && !billLoading;

  const confirmBillOpenRef = useRef(confirmBillOpen);
  const beginCloseRef = useRef<() => void>(() => undefined);

  const beginClose = () => {
    setConfirmBillOpen(false);
    onClose();
  };

  useEscapeDismiss(open, beginClose);

  if (!open && confirmBillOpen) {
    setConfirmBillOpen(false);
  }

  useEffect(() => {
    confirmBillOpenRef.current = confirmBillOpen;
  }, [confirmBillOpen]);

  useEffect(() => {
    beginCloseRef.current = beginClose;
  });

  useEffect(() => {
    if (!registerBackHandler) return;

    if (!open) {
      registerBackHandler(null);
      return;
    }

    registerBackHandler(() => {
      if (confirmBillOpenRef.current) {
        setConfirmBillOpen(false);
        return true;
      }
      beginCloseRef.current();
      return true;
    });

    return () => registerBackHandler(null);
  }, [open, registerBackHandler]);

  if (!mounted) return null;

  const handleConfirmBill = async () => {
    setConfirmBillOpen(false);
    if (!canRequestBill) return;
    setBillLoading(true);

    try {
      const { retryAt } = await requestTableBill(tableId);

      onBillRequested(new Date(retryAt).getTime());
      showToast({
        message: "Cuenta solicitada. Enseguida te atendemos.",
        icon: <ConciergeBell className="size-4" strokeWidth={2.5} />,
        tone: "purple",
      });
    } catch (err) {
      showToast({
        message:
          err instanceof ApiError && err.status === 429
            ? err.message
            : "No se pudo solicitar la cuenta. Inténtalo de nuevo.",
        tone: err instanceof ApiError && err.status === 429 ? "purple" : "red",
      });
    } finally {
      setBillLoading(false);
    }
  };

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center px-6">
      <button
        type="button"
        aria-label="Cerrar historial de pedidos"
        className={`absolute inset-0 bg-text-main/45 ${
          entering ? "animate-admin-backdrop-in" : "animate-admin-backdrop-out"
        }`}
        onClick={beginClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="orders-history-title"
        className={`relative z-10 flex w-full max-w-md flex-col drop-shadow-lg ${
          entering ? "animate-admin-dialog-in" : "animate-admin-dialog-out"
        }`}
        onAnimationEnd={handleAnimationEnd}
      >
        <ReceiptEdge position="top" />

        <div className="flex max-h-[min(65dvh,520px)] flex-col overflow-hidden bg-canvas-white">
          <div className="flex shrink-0 items-center justify-between gap-3 px-5 pt-4 pb-3">
            <h2
              id="orders-history-title"
              className="text-[15px] font-bold text-text-main"
            >
              Pedidos realizados
            </h2>
            <button
              type="button"
              aria-label="Cerrar"
              onClick={beginClose}
              className="shrink-0 rounded-md p-0.5 text-text-muted transition-transform active:scale-90"
            >
              <X className="size-5" strokeWidth={2.5} />
            </button>
          </div>

          <div className="mx-5 border-t border-slate-50" />

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
            {orders.length === 0 ? (
              <p className="py-6 text-center text-[13px] text-text-muted">
                Aún no has enviado ningún pedido.
              </p>
            ) : (
              <ul className="flex flex-col">
                {orders.map((order, index) => {
                  const StatusIcon = CUSTOMER_ORDER_STATUS_ICONS[order.status];
                  const isLast = index === orders.length - 1;

                  return (
                    <li
                      key={order.id}
                      className={
                        isLast ? "pb-1" : "border-b border-slate-50 pb-3 mb-3"
                      }
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="min-w-0 text-[13px] font-semibold text-text-main">
                          Pedido {order.number} - {formatAppTime(order.sentAt)}
                        </h3>
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-50 bg-canvas-muted px-2.5 py-0.5 text-[11px] font-bold text-text-main">
                          <StatusIcon
                            className={`size-3.5 ${CUSTOMER_ORDER_STATUS_TEXT[order.status]}`}
                            strokeWidth={2.4}
                          />
                          {CUSTOMER_ORDER_STATUS_LABELS[order.status]}
                        </span>
                      </div>

                      <ul className="mt-2 flex flex-col gap-1">
                        {order.items.map((item) => (
                          <li
                            key={`${order.id}-${item.dishId}`}
                            className="flex items-baseline justify-between gap-3 text-[13px] text-text-main"
                          >
                            <span className="min-w-0">
                              • {item.quantity}x {item.name}
                            </span>
                            <span className="shrink-0 font-semibold">
                              {formatPrice(item.price * item.quantity)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="shrink-0 border-t border-slate-50 px-5 pt-3 pb-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <span className="text-[13px] font-bold text-text-main">
                Total acumulado
              </span>
              <span className="text-base font-black text-text-main">
                {formatPrice(totalAcumulado)}
              </span>
            </div>

            <button
              type="button"
              disabled={!canRequestBill}
              onClick={() => {
                if (!canRequestBill) return;
                setConfirmBillOpen(true);
              }}
              className={`flex w-full items-center justify-center gap-2 rounded-[9px] px-4 py-2.5 text-[13px] font-bold shadow-sm ${
                billRequested
                  ? "cursor-not-allowed bg-table-cuenta-soft text-white"
                  : billLoading
                    ? "cursor-wait bg-table-cuenta-soft text-white"
                    : allServed
                      ? "bg-table-cuenta text-white transition-transform active:scale-[0.98]"
                      : "cursor-not-allowed bg-btn-disabled-bg text-btn-disabled-text"
              }`}
            >
              <ReceiptEuro className="size-4" strokeWidth={2.4} />
              {billRequested
                ? "Cuenta solicitada"
                : billLoading
                  ? "Solicitando..."
                  : "Solicitar cuenta"}
            </button>
          </div>
        </div>

        <ReceiptEdge position="bottom" />
      </div>

      <ConfirmModal
        open={confirmBillOpen}
        tone="purple"
        icon={<ReceiptEuro className="size-8" strokeWidth={2} />}
        title="¿Solicitar la cuenta?"
        description="Avisaremos a sala para que te traiga la cuenta."
        confirmLabel="Solicitar"
        cancelLabel="Volver"
        onCancel={() => setConfirmBillOpen(false)}
        onConfirm={handleConfirmBill}
      />
    </div>
  );
};

const ReceiptEdge = ({ position }: { position: "top" | "bottom" }) => {
  const isTop = position === "top";

  return (
    <svg
      className="block h-3 w-full shrink-0 text-canvas-white"
      viewBox="0 0 100 8"
      preserveAspectRatio="none"
      aria-hidden
    >
      <polygon
        fill="currentColor"
        points={
          isTop
            ? "0,8 2.5,0 5,8 7.5,0 10,8 12.5,0 15,8 17.5,0 20,8 22.5,0 25,8 27.5,0 30,8 32.5,0 35,8 37.5,0 40,8 42.5,0 45,8 47.5,0 50,8 52.5,0 55,8 57.5,0 60,8 62.5,0 65,8 67.5,0 70,8 72.5,0 75,8 77.5,0 80,8 82.5,0 85,8 87.5,0 90,8 92.5,0 95,8 97.5,0 100,8"
            : "0,0 2.5,8 5,0 7.5,8 10,0 12.5,8 15,0 17.5,8 20,0 22.5,8 25,0 27.5,8 30,0 32.5,8 35,0 37.5,8 40,0 42.5,8 45,0 47.5,8 50,0 52.5,8 55,0 57.5,8 60,0 62.5,8 65,0 67.5,8 70,0 72.5,8 75,0 77.5,8 80,0 82.5,8 85,0 87.5,8 90,0 92.5,8 95,0 97.5,8 100,0"
        }
      />
    </svg>
  );
};
