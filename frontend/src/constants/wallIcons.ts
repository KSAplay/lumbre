import type { ComponentType, CSSProperties } from "react";
import {
  Accessibility,
  Baby,
  BrickWall,
  Cigarette,
  ConciergeBell,
  CookingPot,
  DoorOpen,
  DoorStairwell,
  Martini,
  Music,
  ReceiptEuro,
  Sofa,
  Sun,
  Toilet,
  Trees,
  Warehouse,
  Wine,
} from "lucide-react";
import { ElevatorIcon } from "../components/reception/ElevatorIcon";

/** Props comunes que admiten los iconos del catálogo. */
export type WallIconComponent = ComponentType<{
  className?: string;
  strokeWidth?: number;
  style?: CSSProperties;
}>;

/**
 * Iconos que puede llevar un muro del plano. Las claves coinciden con
 * `WALL_ICONS` de `backend/src/models/Zone.ts`.
 */
export const WALL_ICON_CATALOG = {
  muro: { label: "Muro", icon: BrickWall },
  barra: { label: "Barra", icon: Martini },
  cocina: { label: "Cocina", icon: CookingPot },
  banos: { label: "Baños", icon: Toilet },
  entrada: { label: "Entrada", icon: DoorOpen },
  recepcion: { label: "Recepción", icon: ConciergeBell },
  caja: { label: "Caja", icon: ReceiptEuro },
  almacen: { label: "Almacén", icon: Warehouse },
  bodega: { label: "Bodega", icon: Wine },
  escaleras: { label: "Escaleras", icon: DoorStairwell },
  ascensor: { label: "Ascensor", icon: ElevatorIcon },
  fumadores: { label: "Fumadores", icon: Cigarette },
  accesible: { label: "Accesible", icon: Accessibility },
  infantil: { label: "Zona infantil", icon: Baby },
  salon: { label: "Salón", icon: Sofa },
  terraza: { label: "Terraza", icon: Sun },
  jardin: { label: "Jardín", icon: Trees },
  musica: { label: "Música", icon: Music },
} as const satisfies Record<string, { label: string; icon: WallIconComponent }>;

/** Identificador de un icono de muro. */
export type WallIconId = keyof typeof WALL_ICON_CATALOG;

/** Identificadores del catálogo en el orden en que se ofrecen. */
export const WALL_ICON_IDS = Object.keys(WALL_ICON_CATALOG) as WallIconId[];
