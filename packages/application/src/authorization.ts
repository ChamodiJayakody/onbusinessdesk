import { customRoles, memberPermissionGrants, memberships, type Tx } from "@obd/db";
import {
  cleanCustomPermissions,
  effectivePermissionsIn,
  isPermissionKey,
  isRoleKey,
  resolveScopeIn,
  ROLE_PERMISSIONS,
  type EffectiveScope,
  type PermissionKey,
  type RoleKey,
  type Scope,
} from "@obd/domain";
import { and, eq, sql } from "drizzle-orm";
import { AppError } from "./errors";
import type { Actor } from "./organizations";

/** Phase 2 permissions stay off for the pilot. Flip this when phase 2 launches. */
export const AUTHZ_OPTIONS = { phase2Enabled: false } as const;

export type Member = {
  roleKey: RoleKey;
  /** Set when the person has one of the business's own roles: its permissions replace the built-in role's. */
  customRole: { id: string; name: string } | null;
  /** What this person's role allows (before per-person grants). */
  table: Partial<Record<PermissionKey, Scope>>;
  grants: Set<PermissionKey>;
};

/** Loads the actor's active membership and grants. Must run inside withTenant for this org. */
export async function loadMember(tx: Tx, actor: Actor, orgId: string): Promise<Member | null> {
  // one round trip: the membership, its custom role, and the person's extra permissions
  const [m] = await tx
    .select({
      roleKey: memberships.roleKey,
      customId: customRoles.id,
      customName: customRoles.name,
      customPermissions: customRoles.permissions,
      grantKeys: sql<
        string[]
      >`coalesce((select array_agg(g.permission_key) from ${memberPermissionGrants} g where g.org_id = ${orgId} and g.user_id = ${actor.userId}), '{}')`,
    })
    .from(memberships)
    .leftJoin(customRoles, eq(customRoles.id, memberships.customRoleId))
    .where(
      and(
        eq(memberships.orgId, orgId),
        eq(memberships.userId, actor.userId),
        eq(memberships.status, "active"),
      ),
    )
    .limit(1);
  if (!m || !isRoleKey(m.roleKey)) return null;
  const rows = m.grantKeys.map((key) => ({ key }));
  const grants = new Set(rows.map((r) => r.key).filter(isPermissionKey));
  const custom = m.customId ? { id: m.customId, name: m.customName! } : null;
  const table = custom
    ? cleanCustomPermissions(m.customPermissions ?? {})
    : ROLE_PERMISSIONS[m.roleKey];
  return { roleKey: m.roleKey, customRole: custom, table, grants };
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
  const scope = member && resolveScopeIn(member.table, permission, member.grants, AUTHZ_OPTIONS);
  if (!scope) throw new AppError("FORBIDDEN", "You don't have permission to do that.");
  return scope;
}

export type Access = {
  roleKey: RoleKey;
  /** The business's own role this person has, if any (shown instead of the built-in role's name). */
  customRole: { id: string; name: string } | null;
  permissions: Partial<Record<PermissionKey, EffectiveScope>>;
};

/** Everything the actor may do in this org: for showing and hiding UI. The server still checks each action. */
export async function getAccess(tx: Tx, actor: Actor, orgId: string): Promise<Access | null> {
  const member = await loadMember(tx, actor, orgId);
  if (!member) return null;
  return {
    roleKey: member.roleKey,
    customRole: member.customRole,
    permissions: effectivePermissionsIn(member.table, member.grants, AUTHZ_OPTIONS),
  };
}
