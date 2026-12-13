import type { ReactNode } from "react";
import { Navigate } from "react-router";
import { getStaffSession, getStaffToken } from "../../config/api";
import type { StaffRole } from "../../types/staff";

/** Panel de cada rol (mismo mapa que `redirectPathForRole` del backend). */
const ROLE_HOME: Record<StaffRole, string> = {
  recepcion: "/recepcion",
  cocina: "/cocina",
  camarero: "/camarero",
  backoffice: "/admin",
};

type ProtectedRouteProps = {
  /** Único rol que puede ver la pantalla. */
  role: StaffRole;
  children: ReactNode;
};

/**
 * Restringe una pantalla del personal a su rol.
 *
 * Sin sesión envía al login; con la sesión de otro rol, a su propio panel.
 * La API vuelve a comprobar sesión y rol en cada petición.
 */
export const ProtectedRoute = ({ role, children }: ProtectedRouteProps) => {
  const profile = getStaffSession();

  if (!getStaffToken() || !profile) {
    return <Navigate to="/login" replace />;
  }

  if (profile.role !== role) {
    const home = ROLE_HOME[profile.role as StaffRole];
    return <Navigate to={home ?? "/login"} replace />;
  }

  return <>{children}</>;
};
