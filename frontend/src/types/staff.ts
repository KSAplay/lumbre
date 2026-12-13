/** Rol del personal; coincide con `STAFF_ROLES` del backend. */
export type StaffRole = "recepcion" | "cocina" | "camarero" | "backoffice";

export type StaffMember = {
  id: string;
  name: string;
  role: StaffRole;
  phone: string;
  imageUrl?: string;
  active: boolean;
  /** Fecha de alta en ISO 8601. */
  createdAt: string;
};
