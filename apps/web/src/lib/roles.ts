import type { RoleKey } from "@obd/domain";

export const ROLE_LABELS: Record<RoleKey, string> = {
  owner: "Owner",
  admin: "Admin",
  finance_manager: "Finance Manager",
  project_manager: "Project Manager",
  member: "Member",
  viewer: "Viewer",
};

export const roleLabel = (key: string) => ROLE_LABELS[key as RoleKey] ?? key;
