import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import {
  BrickWall,
  Check,
  Eraser,
  Lock,
  LogOut,
  MapPinOff,
  Monitor,
  Pencil,
  Plus,
  X,
} from "lucide-react";
import { EndDayPinModal } from "../../components/reception/EndDayPinModal";
import { FloorTable } from "../../components/reception/FloorTable";
import { FloorWall } from "../../components/reception/FloorWall";
import {
  ReceptionSidePanel,
  type TablePanelActionKey,
} from "../../components/reception/ReceptionSidePanel";
import type { ReservationFormValues } from "../../components/reception/ReservationModal";
import { ReceptionFloorSkeleton } from "../../components/reception/ReceptionSkeletons";
import { TableIcon } from "../../components/reception/TableIcon";
import { ConfirmModal } from "../../components/ui/ConfirmModal";
import { LiveDateTime } from "../../components/ui/LiveDateTime";
import { LoadErrorState } from "../../components/ui/LoadErrorState";
import { StaffShell } from "../../components/ui/StaffShell";
import { UserMenu, type UserMenuItem } from "../../components/ui/UserMenu";
import { useToast } from "../../components/ui/useToast";
import { ApiError, clearStaffToken } from "../../config/api";
import { useFloorScale } from "../../hooks/useFloorScale";
import { useSocketRefresh } from "../../hooks/useSocketRefresh";
import { closeShift } from "../../services/shiftService";
import {
  maxGuestsForShape,
  VIEW_GRID_PX,
  ZONE_TABS,
} from "../../constants/floorPlan";
import {
  getFloorPlan,
  releaseCleaningTables,
  saveFloorPlan,
  updateTableStatus,
} from "../../services/tableService";
import {
  connectStaff,
  disconnectSocket,
} from "../../services/socketClient";
import { SOCKET_EVENTS } from "../../services/socketEvents";
import type {
  FloorSelection,
  FloorWallData,
  TableNodeData,
  TableOrientation,
  TableReservationInfo,
  TableStatus,
  ZoneId,
} from "../../types/table";
import { useDocumentTitle } from "../../hooks/useDocumentTitle";

/** Mapa acción del panel → estado destino */
const ACTION_NEXT_STATUS: Record<TablePanelActionKey, TableStatus> = {
  seat: "decidiendo",
  reserve: "reservada",
  arrive: "decidiendo",
  "cancel-res": "libre",
  bill: "cuenta",
  paid: "limpiando",
  ready: "libre",
  release: "libre",
};

const RECEPTION_EVENTS = [
  SOCKET_EVENTS.FLOOR_UPDATED,
  SOCKET_EVENTS.TABLE_STATUS,
  SOCKET_EVENTS.TABLES_RELEASED,
] as const;

/**
 * Aplica a las mesas que se están editando el estado en vivo que ha cambiado en el servidor.
 *
 * Conserva la geometría local (posición, orientación) y, mientras la mesa admita
 * cambios (libre o reservada), también la capacidad, la forma y los comensales editados.
 * Una mesa que ya está ocupada toma los valores del servidor, que son los que prevalecen al guardar.
 *
 * @param local - Mesas del editor.
 * @param server - Mesas recién recibidas del servidor.
 * @returns Mesas del editor con el estado en vivo actualizado; las nuevas sin guardar no cambian.
 */
function mergeLiveState(
  local: TableNodeData[],
  server: TableNodeData[],
): TableNodeData[] {
  const liveById = new Map(server.map((t) => [t.id, t]));
  return local.map((table) => {
    const live = liveById.get(table.id);
    if (!live) return table;

    const editable = live.status === "libre" || live.status === "reservada";
    const next: TableNodeData = {
      ...table,
      status: live.status,
      statusChangedAt: live.statusChangedAt,
      ...(editable
        ? {}
        : {
            guestCount: live.guestCount,
            capacity: live.capacity,
            shape: live.shape,
          }),
    };
    if (live.reservation) next.reservation = live.reservation;
    else delete next.reservation;
    if (live.currentSessionId) next.currentSessionId = live.currentSessionId;
    else delete next.currentSessionId;
    if (live.qrToken) next.qrToken = live.qrToken;
    return next;
  });
}

function shapeForGuests(zone: ZoneId, guests: number) {
  if (zone === "terraza") return "circle" as const;
  return guests >= 5 ? ("rectangle" as const) : ("square" as const);
}

export const ReceptionDashboardView = () => {
  useDocumentTitle("Recepción");
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [tables, setTables] = useState<TableNodeData[]>([]);
  const [walls, setWalls] = useState<FloorWallData[]>([]);
  const [floorLoading, setFloorLoading] = useState(true);
  const [floorError, setFloorError] = useState(false);
  const [zone, setZone] = useState<ZoneId>("interior");
  const [selection, setSelection] = useState<FloorSelection | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [appearingIds, setAppearingIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [actionBusy, setActionBusy] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [releaseBusy, setReleaseBusy] = useState(false);
  const [clearZoneOpen, setClearZoneOpen] = useState(false);
  const [endDayOpen, setEndDayOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const mapRef = useRef<HTMLDivElement>(null);
  const floorScale = useFloorScale(mapRef);
  const baselineRef = useRef<{
    tables: TableNodeData[];
    walls: FloorWallData[];
  } | null>(null);
  const zoneIndex = ZONE_TABS.findIndex((t) => t.id === zone);

  const zoneTables = useMemo(
    () => tables.filter((t) => t.zone === zone),
    [tables, zone],
  );

  const zoneWalls = useMemo(
    () => walls.filter((w) => w.zone === zone),
    [walls, zone],
  );

  const selectedTable =
    selection?.kind === "table"
      ? (tables.find((t) => t.id === selection.id) ?? null)
      : null;

  const selectedWall =
    selection?.kind === "wall"
      ? (walls.find((w) => w.id === selection.id) ?? null)
      : null;

  useEffect(() => {
    let cancelled = false;

    const loadFloor = async () => {
      setFloorLoading(true);
      setFloorError(false);
      try {
        const data = await getFloorPlan();
        if (cancelled) return;
        setTables(data.tables);
        setWalls(data.walls);
      } catch {
        if (!cancelled) setFloorError(true);
      } finally {
        if (!cancelled) setFloorLoading(false);
      }
    };

    void loadFloor();
    return () => {
      cancelled = true;
    };
  }, []);

  /** Sustituye el plano local por el del servidor. */
  const loadFloorData = useCallback(async () => {
    try {
      const data = await getFloorPlan();
      setTables(data.tables);
      setWalls(data.walls);
      setFloorError(false);
    } catch {
      /* el siguiente evento reintenta */
    }
  }, []);

  /**
   * Recarga el plano al llegar un evento. En modo edición solo se actualiza el
   * estado en vivo de las mesas, para no pisar lo que se está diseñando.
   */
  const refreshFloor = useCallback(async () => {
    if (!editMode) {
      await loadFloorData();
      return;
    }
    try {
      const data = await getFloorPlan();
      setTables((prev) => mergeLiveState(prev, data.tables));
    } catch {
      /* el siguiente evento reintenta */
    }
  }, [editMode, loadFloorData]);

  useEffect(() => {
    connectStaff();
    return () => disconnectSocket();
  }, []);

  useSocketRefresh(RECEPTION_EVENTS, () => {
    void refreshFloor();
  });

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const clearSelection = () => setSelection(null);

  const handleSelectTable = (id: string) => {
    if (editMode) {
      setSelection({ kind: "table", id });
      return;
    }
    setSelection((prev) =>
      prev?.kind === "table" && prev.id === id ? null : { kind: "table", id },
    );
  };

  const handleSelectWall = (id: string) => {
    if (!editMode) return;
    setSelection({ kind: "wall", id });
  };

  const handlePositionChange = (id: string, x: number, y: number) => {
    setTables((prev) =>
      prev.map((t) => (t.id === id ? { ...t, position: { x, y } } : t)),
    );
  };

  const handleWallChange = (id: string, next: Partial<FloorWallData>) => {
    setWalls((prev) => prev.map((w) => (w.id === id ? { ...w, ...next } : w)));
  };

  /**
   * Cambia los comensales de una mesa libre o reservada.
   *
   * Fuera del modo edición solo se ajusta `guestCount`: `capacity` y `shape`
   * definen la mesa en el plano y únicamente se modifican al editarlo.
   */
  const changeGuests = (tableId: string, delta: 1 | -1) => {
    setTables((prev) =>
      prev.map((t) => {
        if (t.id !== tableId) return t;
        if (t.status !== "libre" && t.status !== "reservada") return t;
        const current = t.guestCount > 0 ? t.guestCount : t.capacity;
        const guestCount = current + delta;
        if (guestCount < 1 || guestCount > maxGuestsForShape(t.shape)) return t;
        if (!editMode) return { ...t, guestCount };
        return {
          ...t,
          guestCount,
          capacity: guestCount,
          shape: shapeForGuests(t.zone, guestCount),
        };
      }),
    );
  };

  const handleAddGuest = (tableId: string) => changeGuests(tableId, 1);

  const handleRemoveGuest = (tableId: string) => changeGuests(tableId, -1);

  const applyLocalStatus = (
    tableId: string,
    status: TableStatus,
    guestCount?: number,
    reservation?: TableReservationInfo,
  ) => {
    setTables((prev) =>
      prev.map((t) => {
        if (t.id !== tableId || t.status === status) return t;
        const nextGuests =
          guestCount ??
          (status === "libre" || status === "limpiando" ? 0 : t.guestCount);
        return {
          ...t,
          status,
          statusChangedAt: Date.now(),
          guestCount: nextGuests,
          reservation: status === "reservada" ? reservation : undefined,
        };
      }),
    );
  };

  const handleTableAction = async (
    tableId: string,
    action: TablePanelActionKey,
  ) => {
    const table = tables.find((t) => t.id === tableId);
    if (!table || actionBusy) return;

    const nextStatus = ACTION_NEXT_STATUS[action];
    let nextGuests = table.guestCount;

    if (action === "seat" || action === "arrive") {
      nextGuests = table.guestCount > 0 ? table.guestCount : table.capacity;
    }
    if (
      action === "cancel-res" ||
      action === "ready" ||
      action === "paid" ||
      action === "release"
    ) {
      nextGuests = 0;
    }

    setActionBusy(true);
    try {
      await updateTableStatus(tableId, {
        status: nextStatus,
        guestCount: nextGuests,
      });
      applyLocalStatus(tableId, nextStatus, nextGuests);
    } catch (err) {
      console.error("No se pudo actualizar el estado de la mesa", err);
    } finally {
      setActionBusy(false);
    }
  };

  /** Reserva la mesa con los datos del formulario; si el servidor la rechaza, la mesa sigue libre. */
  const handleReserveTable = async (
    tableId: string,
    { guestName, time, guestCount }: ReservationFormValues,
  ) => {
    if (actionBusy) return;

    setActionBusy(true);
    try {
      await updateTableStatus(tableId, {
        status: "reservada",
        guestCount,
        reservation: { guestName, time },
      });
      applyLocalStatus(tableId, "reservada", guestCount, { guestName, time });
    } catch (err) {
      console.error("No se pudo reservar la mesa", err);
      showToast({
        message: "No se pudo guardar la reserva. Inténtalo de nuevo.",
        tone: "red",
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleChangeOrientation = (
    tableId: string,
    orientation: TableOrientation,
  ) => {
    setTables((prev) =>
      prev.map((t) => {
        if (t.id !== tableId || t.shape === "circle") return t;
        return { ...t, orientation };
      }),
    );
  };

  const handleAddTable = () => {
    const nextNumber =
      tables.reduce((max, t) => Math.max(max, t.number), 0) + 1;
    const isTerraza = zone === "terraza";
    const newTable: TableNodeData = {
      id: `${isTerraza ? "T" : "I"}${String(nextNumber).padStart(2, "0")}`,
      number: nextNumber,
      capacity: 4,
      shape: isTerraza ? "circle" : "square",
      zone,
      position: { x: 50, y: 50 },
      orientation: "horizontal",
      status: "libre",
      guestCount: 0,
      statusChangedAt: Date.now(),
    };
    setTables((prev) => [...prev, newTable]);
    setSelection({ kind: "table", id: newTable.id });
    setAppearingIds((prev) => new Set(prev).add(newTable.id));
    window.setTimeout(() => {
      setAppearingIds((prev) => {
        const next = new Set(prev);
        next.delete(newTable.id);
        return next;
      });
    }, 400);
  };

  const handleRemoveTable = (tableId: string) => {
    setTables((prev) => prev.filter((table) => table.id !== tableId));
    setSelection((prev) =>
      prev?.kind === "table" && prev.id === tableId ? null : prev,
    );
  };

  const handleRemoveWall = (wallId: string) => {
    setWalls((prev) => prev.filter((wall) => wall.id !== wallId));
    setSelection((prev) =>
      prev?.kind === "wall" && prev.id === wallId ? null : prev,
    );
  };

  const handleConfirmClearZone = () => {
    setTables((prev) => prev.filter((table) => table.zone !== zone));
    setWalls((prev) => prev.filter((wall) => wall.zone !== zone));
    clearSelection();
    setClearZoneOpen(false);
  };

  const handleAddWall = () => {
    const newWall: FloorWallData = {
      id: `W-${zone === "terraza" ? "T" : "I"}${Date.now().toString(36)}`,
      zone,
      icon: "muro",
      x: 40,
      y: 35,
      width: 18,
      height: 6,
      shape: "rectangle",
      rotation: 0,
      corners: { nw: "square", ne: "square", se: "square", sw: "square" },
    };
    setWalls((prev) => [...prev, newWall]);
    setSelection({ kind: "wall", id: newWall.id });
  };

  const enterEditMode = () => {
    baselineRef.current = {
      tables: structuredClone(tables),
      walls: structuredClone(walls),
    };
    clearSelection();
    setEditMode(true);
  };

  const cancelEditMode = () => {
    const baseline = baselineRef.current;
    if (baseline) {
      setTables(baseline.tables);
      setWalls(baseline.walls);
    }
    baselineRef.current = null;
    clearSelection();
    setEditMode(false);
    void loadFloorData();
  };

  const saveEditMode = async () => {
    if (saveBusy) return;
    setSaveBusy(true);
    try {
      await saveFloorPlan(tables, walls);
      await loadFloorData();
      baselineRef.current = null;
      clearSelection();
      setEditMode(false);
      showToast({
        message: "Plano guardado correctamente.",
        tone: "green",
      });
    } catch (err) {
      showToast({
        message:
          err instanceof ApiError && err.status === 409
            ? err.message
            : "No se pudo guardar el plano. Inténtalo de nuevo.",
        tone: "red",
      });
    } finally {
      setSaveBusy(false);
    }
  };

  const handleReleaseCleaning = async () => {
    if (releaseBusy) return;
    setReleaseBusy(true);
    try {
      await releaseCleaningTables();
      setTables((prev) =>
        prev.map((t) =>
          t.status === "limpiando"
            ? {
                ...t,
                status: "libre",
                guestCount: 0,
                statusChangedAt: Date.now(),
                reservation: undefined,
              }
            : t,
        ),
      );
      showToast({
        message: "Mesas en limpieza liberadas.",
        tone: "green",
      });
    } catch {
      showToast({
        message: "No se pudieron liberar las mesas.",
        tone: "red",
      });
    } finally {
      setReleaseBusy(false);
    }
  };

  const lockItem: UserMenuItem = {
    id: "lock",
    label: "Bloquear Pantalla",
    icon: Lock,
    onSelect: () => {
      clearStaffToken();
      navigate("/login");
    },
  };

  /**
   * Abre la confirmación con PIN solo si todas las mesas están libres. El
   * servidor repite la comprobación al cerrar el día.
   */
  const requestEndDay = () => {
    const pending = tables.filter((t) => t.status !== "libre").length;
    if (pending > 0) {
      showToast({
        message:
          pending === 1
            ? "No se puede finalizar el día: queda 1 mesa sin liberar."
            : `No se puede finalizar el día: quedan ${pending} mesas sin liberar.`,
        tone: "red",
      });
      return;
    }
    setEndDayOpen(true);
  };

  /** Cierra el día con el PIN indicado y devuelve al login. */
  const handleEndDay = async (pin: string) => {
    await closeShift(pin);
    clearStaffToken();
    navigate("/login");
  };

  const endShiftItem: UserMenuItem = {
    id: "end-shift",
    label: "Finalizar Día",
    icon: LogOut,
    tone: "danger",
    onSelect: requestEndDay,
  };

  return (
    <>
    <StaffShell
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
      headerRight={
        <>
          <div className="md:hidden">
            <UserMenu items={[lockItem]} />
          </div>
          <div className="hidden md:block">
            <UserMenu items={[lockItem, endShiftItem]} />
          </div>
        </>
      }
    >
      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 py-12 text-center md:hidden">
        <div className="flex size-16 items-center justify-center rounded-full bg-canvas-muted text-text-muted">
          <Monitor className="size-8" strokeWidth={1.75} />
        </div>
        <div className="max-w-xs">
          <h2 className="text-lg font-bold text-text-main">
            Pantalla demasiado pequeña
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-text-muted">
            El mapa de mesas de recepción necesita una tablet o un ordenador.
            Abre Lumbre en un dispositivo más grande.
          </p>
        </div>
      </div>

      <div className="hidden min-h-0 flex-1 md:flex">
        <div
          className={`flex min-h-0 min-w-0 flex-1 flex-col p-5 transition-colors duration-300 lg:p-6 ${
            editMode ? "bg-canvas-dim/40" : "bg-transparent"
          }`}
        >
          {/* Pestañas centradas; en edición se desplazan a la izquierda y aparece el título */}
          <div className="relative mb-4 h-12">
            <div
              className="absolute top-0 grid grid-cols-2 rounded-lg bg-canvas-dim/40 p-1 transition-[left,transform] duration-300 ease-out"
              style={{
                left: editMode ? "0%" : "50%",
                transform: editMode ? "translateX(0)" : "translateX(-50%)",
              }}
              role="tablist"
              aria-label="Zona del plano"
            >
              <span
                aria-hidden
                className="absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-md bg-canvas-white shadow-sm transition-transform duration-300 ease-out"
                style={{
                  transform: `translateX(${zoneIndex * 100}%)`,
                }}
              />
              {ZONE_TABS.map((tab) => {
                const active = zone === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setZone(tab.id);
                      clearSelection();
                    }}
                    className={`relative z-10 min-w-36 cursor-pointer rounded-md px-8 py-2.5 text-sm font-semibold transition-colors duration-200 ${
                      active
                        ? "text-text-main"
                        : "text-text-muted hover:text-text-main"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <h2
              aria-hidden={!editMode}
              className={`pointer-events-none absolute top-1/2 right-0 -translate-y-1/2 text-2xl font-black tracking-wide text-slate-300 uppercase transition-opacity duration-300 ease-out ${
                editMode ? "opacity-100" : "opacity-0"
              }`}
            >
              Modo edición
            </h2>
          </div>

          <div
            className={`relative min-h-0 flex-1 overflow-hidden rounded-lg ring-1 ring-slate-50/80 transition-colors duration-300 ${
              editMode ? "bg-canvas" : "bg-canvas-muted"
            }`}
          >
            <div
              ref={mapRef}
              className="relative h-full min-h-80 w-full"
              onClick={clearSelection}
              role="application"
              aria-label={`Plano de mesas — ${zone === "interior" ? "Interior" : "Terraza"}`}
            >
              {editMode && (
                <div
                  className="pointer-events-none absolute inset-0 opacity-[0.35]"
                  style={{
                    backgroundImage:
                      "linear-gradient(to right, var(--color-canvas-dim) 1px, transparent 1px), linear-gradient(to bottom, var(--color-canvas-dim) 1px, transparent 1px)",
                    backgroundSize: `${VIEW_GRID_PX * floorScale}px ${VIEW_GRID_PX * floorScale}px`,
                  }}
                />
              )}

              {floorLoading && (
                <ReceptionFloorSkeleton zone={zone} scale={floorScale} />
              )}

              {floorError && (
                <LoadErrorState
                  icon={MapPinOff}
                  title="No se pudo cargar el plano de sala"
                />
              )}

              {zoneWalls.map((wall) => (
                <FloorWall
                  key={wall.id}
                  wall={wall}
                  selected={
                    selection?.kind === "wall" && selection.id === wall.id
                  }
                  editMode={editMode}
                  onSelect={handleSelectWall}
                  onChange={handleWallChange}
                  mapRef={mapRef}
                  scale={floorScale}
                />
              ))}

              {zoneTables.map((table) => (
                <FloorTable
                  key={table.id}
                  table={table}
                  selected={
                    selection?.kind === "table" && selection.id === table.id
                  }
                  editMode={editMode}
                  nowMs={nowMs}
                  appearing={appearingIds.has(table.id)}
                  onSelect={handleSelectTable}
                  onPositionChange={handlePositionChange}
                  mapRef={mapRef}
                  scale={floorScale}
                />
              ))}
            </div>

            <div className="absolute right-5 bottom-5 z-30 flex flex-col items-center gap-3">
              {editMode && (
                <>
                  <button
                    type="button"
                    onClick={() => setClearZoneOpen(true)}
                    disabled={zoneTables.length === 0 && zoneWalls.length === 0}
                    className="flex size-14 cursor-pointer items-center justify-center rounded-full bg-terracotta-100 text-toast-red shadow-lg ring-1 ring-terracotta-200 transition-transform active:scale-90 disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100"
                    aria-label="Limpiar zona"
                    title="Limpiar zona"
                  >
                    <Eraser className="size-6" strokeWidth={2} />
                  </button>

                  <button
                    type="button"
                    onClick={handleAddWall}
                    className="relative flex size-14 cursor-pointer items-center justify-center rounded-full bg-canvas-white text-text-main shadow-lg ring-1 ring-slate-50 transition-transform active:scale-90"
                    aria-label="Añadir muro"
                    title="Añadir muro"
                  >
                    <BrickWall className="size-7" strokeWidth={1.75} />
                    <span className="absolute -top-0.5 -right-0.5 flex size-5.5 items-center justify-center rounded-full bg-terracotta-400 text-white">
                      <Plus className="size-3.5" strokeWidth={3} />
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleAddTable}
                    className="relative flex size-14 cursor-pointer items-center justify-center rounded-full bg-canvas-white text-text-main shadow-lg ring-1 ring-slate-50 transition-transform active:scale-90"
                    aria-label="Añadir mesa"
                    title="Añadir mesa"
                  >
                    <TableIcon className="size-7" />
                    <span className="absolute -top-0.5 -right-0.5 flex size-5.5 items-center justify-center rounded-full bg-terracotta-400 text-white">
                      <Plus className="size-3.5" strokeWidth={3} />
                    </span>
                  </button>
                </>
              )}

              <div className="flex items-center gap-3">
                {editMode && (
                  <button
                    type="button"
                    onClick={cancelEditMode}
                    disabled={saveBusy}
                    className="flex size-16 cursor-pointer items-center justify-center rounded-full bg-toast-red text-white shadow-lg ring-1 ring-toast-red/30 transition-transform active:scale-90 disabled:opacity-50"
                    aria-label="Cancelar edición"
                    title="Cancelar"
                  >
                    <X className="size-7" strokeWidth={2.5} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (editMode) {
                      void saveEditMode();
                    } else {
                      enterEditMode();
                    }
                  }}
                  disabled={saveBusy || floorLoading || floorError}
                  className={`flex size-16 cursor-pointer items-center justify-center rounded-full shadow-lg ring-1 transition-transform active:scale-90 disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100 ${
                    editMode
                      ? "bg-table-libre text-white ring-table-libre/30"
                      : "bg-canvas-white text-text-main ring-slate-50"
                  }`}
                  aria-label={
                    editMode ? "Guardar posiciones" : "Editar posiciones"
                  }
                  title={editMode ? "Guardar" : "Editar plano"}
                >
                  {editMode ? (
                    <Check className="size-7" strokeWidth={2.5} />
                  ) : (
                    <Pencil className="size-6" />
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>

        <ReceptionSidePanel
          loading={floorLoading}
          error={floorError}
          tables={zoneTables}
          selectedTable={
            selectedTable && selectedTable.zone === zone ? selectedTable : null
          }
          selectedWall={
            selectedWall && selectedWall.zone === zone ? selectedWall : null
          }
          editMode={editMode}
          nowMs={nowMs}
          actionBusy={actionBusy}
          onClearSelection={clearSelection}
          onAddGuest={handleAddGuest}
          onRemoveGuest={handleRemoveGuest}
          onTableAction={handleTableAction}
          onReserve={handleReserveTable}
          onChangeOrientation={handleChangeOrientation}
          onChangeWall={handleWallChange}
          onRemoveTable={handleRemoveTable}
          onRemoveWall={handleRemoveWall}
          onReleaseCleaningTables={handleReleaseCleaning}
          releaseCleaningBusy={releaseBusy}
        />
      </div>
    </StaffShell>

    <ConfirmModal
      open={clearZoneOpen}
      tone="terracotta"
      icon={<Eraser className="size-8" strokeWidth={2} />}
      title="¿Limpiar la zona?"
      description={`Se borrarán todas las mesas y todos los muros de ${zone === "interior" ? "Interior" : "Terraza"}.`}
      confirmLabel="Limpiar"
      cancelLabel="Cancelar"
      onCancel={() => setClearZoneOpen(false)}
      onConfirm={handleConfirmClearZone}
    />

    <EndDayPinModal
      open={endDayOpen}
      onSubmit={handleEndDay}
      onCancel={() => setEndDayOpen(false)}
    />
    </>
  );
};
