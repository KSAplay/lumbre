import type { StaffRole } from "../services/authService";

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
