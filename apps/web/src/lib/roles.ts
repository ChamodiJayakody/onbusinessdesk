import type { RoleKey } from "@obd/domain";

export const ROLE_LABELS: Record<RoleKey, string> = {
  owner: "Owner",
  admin: "Admin",
  finance_manager: "Finance Manager",
  project_manager: "Project Manager",
  member: "Member",
  viewer: "Viewer",
};

/** A role's name: the business's own role when the person has one, else the built-in role's. */
export const roleLabel = (key: string, customName?: string | null) =>
  customName ?? ROLE_LABELS[key as RoleKey] ?? key;
