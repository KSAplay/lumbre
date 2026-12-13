import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import {
  BellRing,
  ChefHat,
  ClipboardCheck,
  CookingPot,
  Lock,
} from "lucide-react";
import { KitchenAlertModal } from "../../components/kitchen/KitchenAlertModal";
import { KitchenBoardSkeleton } from "../../components/kitchen/KitchenBoardSkeleton";
import { KitchenTicketBoard } from "../../components/kitchen/KitchenTicketBoard";
import { KitchenTicketCard } from "../../components/kitchen/KitchenTicketCard";
import { LiveDateTime } from "../../components/ui/LiveDateTime";
import { LoadErrorState } from "../../components/ui/LoadErrorState";
import { StaffShell } from "../../components/ui/StaffShell";
import { UserMenu, type UserMenuItem } from "../../components/ui/UserMenu";
import { useToast } from "../../components/ui/useToast";
import { ApiError, clearStaffToken } from "../../config/api";
import { useSocketRefresh } from "../../hooks/useSocketRefresh";
import { KITCHEN_ALERTS } from "../../constants/kitchenAlerts";
import {
  completeKitchenTicket,
  getKitchenTickets,
  restoreKitchenTicket,
  setKitchenItemDone,
  setKitchenTicketAlert,
} from "../../services/kitchenService";
import {
  connectStaff,
  disconnectSocket,
} from "../../services/socketClient";
import { SOCKET_EVENTS } from "../../services/socketEvents";
import type { KitchenAlertType, KitchenTicket } from "../../types/kitchen";
import { useDocumentTitle } from "../../hooks/useDocumentTitle";

type KdsTab = "pending" | "completed";

const TABS: { id: KdsTab; label: string }[] = [
  { id: "pending", label: "En cocina" },
  { id: "completed", label: "Terminadas" },
];

const KITCHEN_EVENTS = [
  SOCKET_EVENTS.ORDER_STATUS,
  SOCKET_EVENTS.ORDER_ITEM_DONE,
  SOCKET_EVENTS.ORDER_ALERT,
] as const;

/**
 * Indica si la comanda se terminó en el mismo día civil local que `nowMs`.
 */
function isCompletedToday(ticket: KitchenTicket, nowMs: number): boolean {
  const completedAt = ticket.completedAt;
  if (!completedAt) return false;

  const now = new Date(nowMs);
  return (
    completedAt.getFullYear() === now.getFullYear() &&
    completedAt.getMonth() === now.getMonth() &&
    completedAt.getDate() === now.getDate()
  );
}

export const KitchenKDSView = () => {
  useDocumentTitle("Cocina");
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [tab, setTab] = useState<KdsTab>("pending");
  const [tickets, setTickets] = useState<KitchenTicket[]>([]);
  const [completed, setCompleted] = useState<KitchenTicket[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [dataError, setDataError] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [alertModalOpen, setAlertModalOpen] = useState(false);
  const [alertTicketId, setAlertTicketId] = useState<string | null>(null);

  const tabIndex = TABS.findIndex((item) => item.id === tab);
  const alertTicket = tickets.find((ticket) => ticket.id === alertTicketId);

  useEffect(() => {
    let cancelled = false;

    const loadTickets = async () => {
      setDataLoading(true);
      setDataError(false);
      try {
        const data = await getKitchenTickets();
        if (cancelled) return;
        setTickets(data.tickets);
        setCompleted(data.completed);
      } catch {
        if (!cancelled) setDataError(true);
      } finally {
        if (!cancelled) setDataLoading(false);
      }
    };

    void loadTickets();
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshTickets = useCallback(async () => {
    try {
      const data = await getKitchenTickets();
      setTickets(data.tickets);
      setCompleted(data.completed);
      setDataError(false);
    } catch {
      /* el siguiente evento reintenta */
    }
  }, []);

  useEffect(() => {
    connectStaff();
    return () => disconnectSocket();
  }, []);

  useSocketRefresh(KITCHEN_EVENTS, () => {
    void refreshTickets();
  });

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const handleToggleItem = useCallback(
    async (ticketId: string, itemId: string) => {
      const ticket = tickets.find((t) => t.id === ticketId);
      const item = ticket?.items.find((i) => i.id === itemId);
      if (!ticket || !item) return;

      const nextDone = !item.done;
      setTickets((prev) =>
        prev.map((t) =>
          t.id !== ticketId
            ? t
            : {
                ...t,
                items: t.items.map((i) =>
                  i.id === itemId ? { ...i, done: nextDone } : i,
                ),
              },
        ),
      );

      try {
        await setKitchenItemDone(ticketId, itemId, nextDone);
      } catch {
        setTickets((prev) =>
          prev.map((t) =>
            t.id !== ticketId
              ? t
              : {
                  ...t,
                  items: t.items.map((i) =>
                    i.id === itemId ? { ...i, done: item.done } : i,
                  ),
                },
          ),
        );
        showToast({
          message: "No se pudo actualizar el plato.",
          tone: "red",
        });
      }
    },
    [showToast, tickets],
  );

  const handleOpenAlerts = useCallback((ticketId: string) => {
    setAlertTicketId(ticketId);
    setAlertModalOpen(true);
  }, []);

  const handleComplete = useCallback(
    async (ticketId: string) => {
      const ticket = tickets.find((item) => item.id === ticketId);
      if (!ticket) return;

      try {
        await completeKitchenTicket(ticketId);
        setTickets((prev) => prev.filter((item) => item.id !== ticketId));
        setCompleted((prev) => [
          {
            ...ticket,
            alert: null,
            completedAt: new Date(),
          },
          ...prev,
        ]);
      } catch {
        showToast({
          message: "No se pudo terminar la comanda.",
          tone: "red",
        });
      }
    },
    [showToast, tickets],
  );

  const handleRestore = useCallback(
    async (ticketId: string) => {
      const ticket = completed.find((item) => item.id === ticketId);
      if (!ticket) return;

      try {
        await restoreKitchenTicket(ticketId);
        setCompleted((prev) => prev.filter((item) => item.id !== ticketId));
        setTickets((prev) =>
          [...prev, { ...ticket, completedAt: undefined }].sort(
            (a, b) => a.sentAt.getTime() - b.sentAt.getTime(),
          ),
        );
      } catch (error) {
        showToast({
          message:
            error instanceof ApiError && error.status === 409
              ? error.message
              : "No se pudo restaurar la comanda.",
          tone: "red",
        });
      }
    },
    [completed, showToast],
  );

  const applyTicketAlert = async (alert: KitchenAlertType | null) => {
    if (!alertTicketId) return;
    const previous = tickets.find((t) => t.id === alertTicketId)?.alert ?? null;

    setTickets((prev) =>
      prev.map((ticket) =>
        ticket.id === alertTicketId ? { ...ticket, alert } : ticket,
      ),
    );
    setAlertModalOpen(false);

    try {
      await setKitchenTicketAlert(alertTicketId, alert);
    } catch {
      setTickets((prev) =>
        prev.map((ticket) =>
          ticket.id === alertTicketId ? { ...ticket, alert: previous } : ticket,
        ),
      );
      showToast({
        message: "No se pudo actualizar la alerta.",
        tone: "red",
      });
    }
  };

  const handleSelectAlert = (alert: KitchenAlertType) => {
    const config = KITCHEN_ALERTS[alert];
    void applyTicketAlert(alert);
    showToast({
      message: `${config.label} · ${alertTicket?.tableLabel ?? ""}`,
      icon: <BellRing className="size-4" strokeWidth={2.5} />,
      tone: config.toastTone,
    });
  };

  const handleCloseAlerts = useCallback(() => setAlertModalOpen(false), []);

  const completedToday = completed.filter((ticket) =>
    isCompletedToday(ticket, nowMs),
  );
  const visibleTickets = tab === "pending" ? tickets : completedToday;

  const userMenuItems: UserMenuItem[] = [
    {
      id: "lock",
      label: "Bloquear Pantalla",
      icon: Lock,
      onSelect: () => {
        clearStaffToken();
        navigate("/login");
      },
    },
  ];

  return (
    <StaffShell
      fixedHeight
      headerCenter={
        <>
          <LiveDateTime
            layout="time"
            showSeconds={false}
            className="text-base font-bold tracking-wide text-white tabular-nums md:hidden"
          />
          <LiveDateTime
            layout="stacked"
            showSeconds
            className="hidden items-center gap-0.5 text-center text-[11px] font-medium text-white/85 md:flex md:text-sm [&>span:last-child]:text-2xl [&>span:last-child]:font-bold [&>span:last-child]:tracking-wide [&>span:last-child]:text-white md:[&>span:last-child]:text-3xl"
          />
        </>
      }
      headerRight={<UserMenu items={userMenuItems} />}
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex shrink-0 flex-col gap-3 px-4 pt-4 md:grid md:grid-cols-[1fr_auto_1fr] md:items-center md:gap-4 md:px-6 md:pt-5 lg:px-8">
          <div aria-hidden className="hidden md:block" />
          <div
            className="relative grid grid-cols-2 rounded-lg bg-canvas-dim/40 p-1 md:w-auto"
            role="tablist"
            aria-label="Comandas"
          >
            <span
              aria-hidden
              className="absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-md bg-canvas-white shadow-sm transition-transform duration-300 ease-out"
              style={{ transform: `translateX(${tabIndex * 100}%)` }}
            />
            {TABS.map((item) => {
              const active = tab === item.id;
              const count =
                item.id === "pending" ? tickets.length : completedToday.length;

              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className={`relative z-10 flex min-w-0 cursor-pointer items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-semibold md:min-w-44 md:px-6 md:py-3 md:text-base transition-colors duration-200 ${
                    active
                      ? "text-text-main"
                      : "text-text-muted hover:text-text-main"
                  }`}
                >
                  {item.label}
                  {dataLoading || dataError ? (
                    <span
                      aria-hidden
                      className={`h-6 w-7 rounded-full ${
                        dataLoading ? "animate-pulse" : ""
                      } ${active ? "bg-terracotta-100" : "bg-canvas-white/70"}`}
                    />
                  ) : (
                    <span
                      className={`min-w-7 rounded-full px-2 py-0.5 text-sm font-bold tabular-nums transition-colors duration-200 ${
                        active
                          ? "bg-terracotta-300 text-white"
                          : "bg-canvas-white/70 text-text-muted"
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <ul
            className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs font-semibold text-text-muted md:justify-end md:justify-self-end md:gap-x-4 md:text-sm"
            aria-label="Leyenda de tiempos"
          >
            <li className="flex items-center gap-1.5">
              <span className="size-3 rounded-full bg-status-listo" />
              &lt; 10 min
            </li>
            <li className="flex items-center gap-1.5">
              <span className="size-3 rounded-full bg-status-preparando" />
              10–20 min
            </li>
            <li className="flex items-center gap-1.5">
              <span className="size-3 rounded-full bg-status-urgente" />
              &gt; 20 min
            </li>
          </ul>
        </div>

        {dataLoading ? (
          <KitchenBoardSkeleton />
        ) : dataError ? (
          <LoadErrorState
            icon={CookingPot}
            title="No se pudieron cargar las comandas"
            className="flex-1 pb-16"
          />
        ) : (
          <KitchenTicketBoard
            key={tab}
            tickets={visibleTickets}
            renderTicket={(ticket, enterDelayMs) => (
              <KitchenTicketCard
                ticket={ticket}
                nowMs={nowMs}
                mode={tab}
                enterDelayMs={enterDelayMs}
                onToggleItem={handleToggleItem}
                onOpenAlerts={handleOpenAlerts}
                onComplete={handleComplete}
                onRestore={handleRestore}
              />
            )}
            emptyState={
              <div className="flex flex-col items-center text-center">
                <div className="flex size-20 items-center justify-center rounded-full bg-canvas-muted text-text-muted">
                  {tab === "pending" ? (
                    <ChefHat className="size-10" strokeWidth={1.75} />
                  ) : (
                    <ClipboardCheck className="size-10" strokeWidth={1.75} />
                  )}
                </div>
                <p className="mt-4 text-xl font-bold text-text-main">
                  {tab === "pending"
                    ? "No hay comandas pendientes"
                    : "Aún no hay comandas terminadas"}
                </p>
                <p className="mt-1.5 max-w-sm text-base text-text-muted">
                  {tab === "pending"
                    ? "Las nuevas rondas aparecerán aquí en orden de llegada."
                    : "Aquí solo se muestran las comandas terminadas hoy."}
                </p>
              </div>
            }
          />
        )}
      </div>

      <KitchenAlertModal
        open={alertModalOpen}
        subtitle={
          alertTicket
            ? `${alertTicket.tableLabel} · #${alertTicket.number}`
            : ""
        }
        activeAlert={alertTicket?.alert ?? null}
        onSelect={handleSelectAlert}
        onClear={() => void applyTicketAlert(null)}
        onClose={handleCloseAlerts}
      />
    </StaffShell>
  );
};
