import { resolveScopeIn, type EffectiveScope } from "./authorization";
import {
  PERMISSIONS,
  ROLE_KEYS,
  ROLE_PERMISSIONS,
  type PermissionKey,
  type RoleKey,
  type Scope,
} from "./permissions";

/**
 * Custom roles: a business makes its own roles (for example "Cashier") by picking permissions.
 *  - only permissions some built-in role other than Owner can have are offered, at the scopes
 *    those roles use (a permission only Owners hold, such as transferring ownership, never is)
 *  - a permission that a built-in role only gets when the Owner grants it can be put straight
 *    into a custom role (as the whole business): the Owner is the one making the role
 *  - someone with a custom role keeps "member" as their built-in role underneath, so the rules
 *    about Owners and Admins never apply to them
 */

/** The value used in forms and invitations for a custom role. */
export const CUSTOM_ROLE_PREFIX = "custom:";
export const MAX_CUSTOM_ROLES = 20;

export type CustomRolePermissions = Partial<Record<PermissionKey, EffectiveScope>>;

const NON_OWNER = ROLE_KEYS.filter((r) => r !== "owner");
const WIDTH: Record<EffectiveScope, number> = { ALL: 4, PROJ: 3, LINKED: 2, OWN: 1 };

/** For each permission a custom role may have: the scopes it may have it at, widest first. */
export const CUSTOM_ROLE_CHOICES: Partial<Record<PermissionKey, EffectiveScope[]>> = (() => {
  const out: Partial<Record<PermissionKey, EffectiveScope[]>> = {};
  for (const key of Object.keys(PERMISSIONS) as PermissionKey[]) {
    if (PERMISSIONS[key].phase !== "pilot") continue;
    const scopes = new Set<EffectiveScope>();
    for (const role of NON_OWNER) {
      const s = ROLE_PERMISSIONS[role][key];
      if (s) scopes.add(s === "GRANT" ? "ALL" : s);
    }
    if (scopes.size) out[key] = [...scopes].sort((a, b) => WIDTH[b] - WIDTH[a]);
  }
  return out;
})();

/** Keeps only permissions and scopes a custom role may have. */
export function cleanCustomPermissions(input: Record<string, unknown>): CustomRolePermissions {
  const out: CustomRolePermissions = {};
  for (const [key, scope] of Object.entries(input)) {
    const choices = CUSTOM_ROLE_CHOICES[key as PermissionKey];
    if (choices?.includes(scope as EffectiveScope))
      out[key as PermissionKey] = scope as EffectiveScope;
  }
  return out;
}

/** A built-in role's permissions, as a starting point for a custom role. */
export function customPermissionsFrom(role: RoleKey): CustomRolePermissions {
  return cleanCustomPermissions(
    Object.fromEntries(
      Object.entries(ROLE_PERMISSIONS[role]).map(([k, s]) => [k, s === "GRANT" ? null : s]),
    ),
  );
}

/** Does `table` (a role's permissions) allow everything in `perms`, at least as widely? */
export function permissionsWithin(
  perms: CustomRolePermissions,
  table: Partial<Record<PermissionKey, Scope>>,
): boolean {
  return (Object.entries(perms) as [PermissionKey, EffectiveScope][]).every(([key, scope]) => {
    const mine = resolveScopeIn(table, key);
    return mine !== null && WIDTH[mine] >= WIDTH[scope];
  });
}

/**
 * Can someone with this built-in role give a person this custom role?
 * Owners: always. Admins: only when the role allows nothing the Admin can't do themselves.
 * (Someone with a custom role: see `permissionsWithin` with their own role's permissions.)
 */
export function canAssignCustomRole(actorRole: RoleKey, perms: CustomRolePermissions): boolean {
  if (actorRole === "owner") return true;
  if (actorRole !== "admin") return false;
  return permissionsWithin(perms, ROLE_PERMISSIONS.admin);
}

export const roleChoiceOf = (customRoleId: string) => `${CUSTOM_ROLE_PREFIX}${customRoleId}`;
export function customRoleIdOf(choice: string): string | null {
  return choice.startsWith(CUSTOM_ROLE_PREFIX) ? choice.slice(CUSTOM_ROLE_PREFIX.length) : null;
}
