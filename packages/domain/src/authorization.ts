import {
  PERMISSIONS,
  ROLE_KEYS,
  ROLE_PERMISSIONS,
  type PermissionKey,
  type RoleKey,
  type Scope,
} from "./permissions";

/** A scope the person actually has after GRANT has been resolved. */
export type EffectiveScope = Exclude<Scope, "GRANT">;

export type AuthzOptions = {
  /** Phase 2 permissions stay off until we launch phase 2. */
  phase2Enabled?: boolean;
};

export function isRoleKey(value: string): value is RoleKey {
  return (ROLE_KEYS as readonly string[]).includes(value);
}

export function isPermissionKey(value: string): value is PermissionKey {
  return Object.hasOwn(PERMISSIONS, value);
}

/**
 * What can this role do for this permission?
 * Returns the scope, or null when denied (default deny).
 * GRANT permissions are allowed (as ALL) only if the Owner granted them to this person.
 */
export function resolveScope(
  role: RoleKey,
  permission: PermissionKey,
  grants: ReadonlySet<PermissionKey> = new Set(),
  opts: AuthzOptions = {},
): EffectiveScope | null {
  return resolveScopeIn(ROLE_PERMISSIONS[role], permission, grants, opts);
}

/** The same, for any table of permissions: a built-in role's, or a custom role's. */
export function resolveScopeIn(
  table: Partial<Record<PermissionKey, Scope>>,
  permission: PermissionKey,
  grants: ReadonlySet<PermissionKey> = new Set(),
  opts: AuthzOptions = {},
): EffectiveScope | null {
  if (PERMISSIONS[permission].phase === "phase2" && !opts.phase2Enabled) return null;
  const scope = table[permission];
  if (!scope) return null;
  if (scope === "GRANT") return grants.has(permission) ? "ALL" : null;
  return scope;
}

/** Every permission this person has, with its scope. Used to show/hide screens (the server still checks). */
export function effectivePermissions(
  role: RoleKey,
  grants: ReadonlySet<PermissionKey> = new Set(),
  opts: AuthzOptions = {},
): Partial<Record<PermissionKey, EffectiveScope>> {
  return effectivePermissionsIn(ROLE_PERMISSIONS[role], grants, opts);
}

export function effectivePermissionsIn(
  table: Partial<Record<PermissionKey, Scope>>,
  grants: ReadonlySet<PermissionKey> = new Set(),
  opts: AuthzOptions = {},
): Partial<Record<PermissionKey, EffectiveScope>> {
  const out: Partial<Record<PermissionKey, EffectiveScope>> = {};
  for (const key of Object.keys(PERMISSIONS) as PermissionKey[]) {
    const scope = resolveScopeIn(table, key, grants, opts);
    if (scope) out[key] = scope;
  }
  return out;
}

/**
 * Can `actorRole` give someone `targetRole`? (Blueprint §4.1)
 * Owner: any role. Admin: any role except Owner. Everyone else: no.
 */
export function canAssignRole(actorRole: RoleKey, targetRole: RoleKey): boolean {
  if (actorRole === "owner") return true;
  if (actorRole === "admin") return targetRole !== "owner";
  return false;
}

/**
 * For scoped permissions, does this record fall inside the scope?
 * The caller supplies the facts about the record (from the database).
 */
export function scopeCovers(
  scope: EffectiveScope,
  facts: { isProjectMember?: boolean; isOwnRecord?: boolean; linkedAllowed?: boolean },
): boolean {
  switch (scope) {
    case "ALL":
      return true;
    case "PROJ":
      return facts.isProjectMember === true;
    case "OWN":
      return facts.isOwnRecord === true;
    case "LINKED":
      return facts.linkedAllowed === true;
  }
}
