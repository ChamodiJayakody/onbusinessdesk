import { memberPermissionGrants, memberships, type Tx } from "@obd/db";
import {
  effectivePermissions,
  isPermissionKey,
  isRoleKey,
  resolveScope,
  type EffectiveScope,
  type PermissionKey,
  type RoleKey,
} from "@obd/domain";
import { and, eq } from "drizzle-orm";
import { AppError } from "./errors";
import type { Actor } from "./organizations";

/** Phase 2 permissions stay off for the pilot. Flip this when phase 2 launches. */
export const AUTHZ_OPTIONS = { phase2Enabled: false } as const;

export type Member = { roleKey: RoleKey; grants: Set<PermissionKey> };

/** Loads the actor's active membership and grants. Must run inside withTenant for this org. */
export async function loadMember(tx: Tx, actor: Actor, orgId: string): Promise<Member | null> {
  const [m] = await tx
    .select({ roleKey: memberships.roleKey })
    .from(memberships)
    .where(
      and(
        eq(memberships.orgId, orgId),
        eq(memberships.userId, actor.userId),
        eq(memberships.status, "active"),
      ),
    )
    .limit(1);
  if (!m || !isRoleKey(m.roleKey)) return null;

  const rows = await tx
    .select({ key: memberPermissionGrants.permissionKey })
    .from(memberPermissionGrants)
    .where(
      and(eq(memberPermissionGrants.orgId, orgId), eq(memberPermissionGrants.userId, actor.userId)),
    );
  const grants = new Set(rows.map((r) => r.key).filter(isPermissionKey));
  return { roleKey: m.roleKey, grants };
}

/**
 * The single gate every use case goes through (Blueprint §4.2: deny by default, check on the server).
 * Returns the scope the actor has, or throws FORBIDDEN.
 */
export async function authorize(
  tx: Tx,
  actor: Actor,
  orgId: string,
  permission: PermissionKey,
): Promise<EffectiveScope> {
  const member = await loadMember(tx, actor, orgId);
  const scope = member && resolveScope(member.roleKey, permission, member.grants, AUTHZ_OPTIONS);
  if (!scope) throw new AppError("FORBIDDEN", "You don't have permission to do that.");
  return scope;
}

export type Access = {
  roleKey: RoleKey;
  permissions: Partial<Record<PermissionKey, EffectiveScope>>;
};

/** Everything the actor may do in this org: for showing and hiding UI. The server still checks each action. */
export async function getAccess(tx: Tx, actor: Actor, orgId: string): Promise<Access | null> {
  const member = await loadMember(tx, actor, orgId);
  if (!member) return null;
  return {
    roleKey: member.roleKey,
    permissions: effectivePermissions(member.roleKey, member.grants, AUTHZ_OPTIONS),
  };
}
