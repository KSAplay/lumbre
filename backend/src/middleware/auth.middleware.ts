import type { NextFunction, Request, RequestHandler, Response } from "express";
import { Staff, type StaffRole } from "../models/Staff.js";
import { HttpError } from "../utils/httpError.js";
import { verifyStaffToken } from "../utils/jwt.js";

/**
 * Comprueba que el empleado del token siga existiendo y activo.
 *
 * @param staffId - `sub` del JWT.
 * @returns Rol vigente en base de datos, o `null` si el empleado no existe o está desactivado.
 */
export async function findActiveStaffRole(
  staffId: string,
): Promise<StaffRole | null> {
  const staff = await Staff.findById(staffId).select("role active").lean();
  if (!staff || staff.active === false) return null;
  return staff.role;
}

/**
 * Exige `Authorization: Bearer <jwt>` válido y adjunta `req.staff`.
 *
 * El rol se lee de la base de datos, no del token: una desactivación o un cambio
 * de rol surten efecto en la siguiente petición.
 */
export const authMiddleware: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    next(new HttpError(401, "No autorizado"));
    return;
  }

  const token = header.slice("Bearer ".length).trim();
  if (!token) {
    next(new HttpError(401, "No autorizado"));
    return;
  }

  let staffId: string;
  try {
    staffId = verifyStaffToken(token).sub;
  } catch {
    next(new HttpError(401, "Token inválido o caducado"));
    return;
  }

  findActiveStaffRole(staffId)
    .then((role) => {
      if (!role) {
        next(new HttpError(401, "Sesión no válida"));
        return;
      }
      req.staff = { id: staffId, role };
      next();
    })
    .catch(next);
};

/**
 * Restringe la ruta a uno o más roles tras `authMiddleware`.
 *
 * @param roles - Roles permitidos.
 */
export function requireRole(...roles: StaffRole[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.staff) {
      next(new HttpError(401, "No autorizado"));
      return;
    }
    if (!roles.includes(req.staff.role)) {
      next(new HttpError(403, "No tienes permiso para esta acción"));
      return;
    }
    next();
  };
}
