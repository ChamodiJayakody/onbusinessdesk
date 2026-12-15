import { auditEvents, customRoles, memberships, withTenant, type Db, type Tx } from "@obd/db";
import {
  canAssignCustomRole,
  canAssignRole,
  cleanCustomPermissions,
  customRoleIdOf,
  isRoleKey,
  MAX_CUSTOM_ROLES,
  permissionsWithin,
  type CustomRolePermissions,
  type RoleKey,
} from "@obd/domain";
import { and, asc, count, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { authorize, loadMember, type Member } from "./authorization";
import { AppError } from "./errors";
import { parseInput } from "./input";
import type { Actor } from "./organizations";

/**
 * Custom roles (Team & access → Roles): a business's own roles with the permissions it picks.
 *  - only an Owner makes, changes or deletes them
 *  - people with one are Members underneath, with the role's permissions instead of a Member's
 *  - Owners can give anyone a custom role; Admins only roles that allow nothing more than they can do
 *  - a role in use can't be deleted: give those people another role first
 */

export type CustomRole = {
  id: string;
  name: string;
  description: string | null;
  permissions: CustomRolePermissions;
  /** Active and disabled people who have it. */
  people: number;
};

const NOT_FOUND = () => new AppError("NOT_FOUND", "That role doesn't exist any more.");

async function ownerOnly(tx: Tx, actor: Actor, orgId: string): Promise<Member> {
  const me = await loadMember(tx, actor, orgId);
  if (!me || me.roleKey !== "owner")
    throw new AppError("FORBIDDEN", "Only an Owner can make or change roles.");
  return me;
}

export async function listCustomRoles(db: Db, actor: Actor, orgId: string): Promise<CustomRole[]> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "iam.member.read");
    const rows = await tx
      .select({
        id: customRoles.id,
        name: customRoles.name,
        description: customRoles.description,
        permissions: customRoles.permissions,
        people: sql<number>`(select count(*)::int from ${memberships} m where m.custom_role_id = "custom_roles"."id")`,
      })
      .from(customRoles)
      .where(eq(customRoles.orgId, orgId))
      .orderBy(asc(sql`lower(${customRoles.name})`));
    return rows.map((r) => ({ ...r, permissions: cleanCustomPermissions(r.permissions) }));
  });
}

const roleInput = z.object({
  name: z
    .string("Give the role a name")
    .trim()
    .min(1, "Give the role a name")
    .max(40, "Keep the name under 40 characters"),
  description: z.preprocess(
    (v) => (typeof v === "string" && v.trim() ? v.trim() : null),
    z.string().max(200, "Keep the description under 200 characters").nullable(),
  ),
  permissions: z.record(z.string(), z.unknown()).default({}),
});

const BUILT_IN_NAMES = new Set([
  "owner",
  "admin",
  "finance manager",
  "project manager",
  "member",
  "viewer",
]);

function parseRole(input: unknown) {
  const q = parseInput(roleInput, input);
  if (BUILT_IN_NAMES.has(q.name.toLowerCase()))
    throw new AppError("VALIDATION", "That name is taken by a built-in role. Pick another.");
  const permissions = cleanCustomPermissions(q.permissions);
  if (Object.keys(permissions).length === 0)
    throw new AppError("VALIDATION", "Switch on at least one thing this role can do.");
  return { name: q.name, description: q.description, permissions };
}

/** A unique-name clash from the database (the driver's error may be wrapped as `cause`). */
const nameTaken = (e: unknown): boolean => {
  if (typeof e !== "object" || e === null) return false;
  if ((e as { code?: string }).code === "23505") return true;
  return nameTaken((e as { cause?: unknown }).cause);
};

async function audit(
  tx: Tx,
  actor: Actor,
  orgId: string,
  action: string,
  id: string,
  data: object,
) {
  await tx.insert(auditEvents).values({
    orgId,
    actorType: "user",
    actorUserId: actor.userId,
    action,
    entityType: "custom_role",
    entityId: id,
    data,
  });
}

export async function createCustomRole(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
): Promise<string> {
  const role = parseRole(input);
  try {
    return await withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
      await ownerOnly(tx, actor, orgId);
      const [n] = await tx
        .select({ n: count() })
        .from(customRoles)
        .where(eq(customRoles.orgId, orgId));
      if ((n?.n ?? 0) >= MAX_CUSTOM_ROLES)
        throw new AppError("VALIDATION", `A business can have at most ${MAX_CUSTOM_ROLES} roles.`);
      const [row] = await tx
        .insert(customRoles)
        .values({ orgId, ...role })
        .returning({ id: customRoles.id });
      await audit(tx, actor, orgId, "role.created", row!.id, {
        name: role.name,
        permissions: Object.keys(role.permissions).length,
      });
      return row!.id;
    });
  } catch (e) {
    if (nameTaken(e)) throw new AppError("VALIDATION", "There is already a role with that name.");
    throw e;
  }
}

/** Changes a role; everyone who has it gets the new permissions at once. */
export async function updateCustomRole(
  db: Db,
  actor: Actor,
  orgId: string,
  roleId: string,
  input: unknown,
): Promise<void> {
  if (!z.uuid().safeParse(roleId).success) throw NOT_FOUND();
  const role = parseRole(input);
  try {
    await withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
      await ownerOnly(tx, actor, orgId);
      const done = await tx
        .update(customRoles)
        .set({ ...role, updatedAt: new Date() })
        .where(and(eq(customRoles.orgId, orgId), eq(customRoles.id, roleId)))
        .returning({ id: customRoles.id });
      if (!done.length) throw NOT_FOUND();
      await audit(tx, actor, orgId, "role.updated", roleId, {
        name: role.name,
        permissions: Object.keys(role.permissions).length,
      });
    });
  } catch (e) {
    if (nameTaken(e)) throw new AppError("VALIDATION", "There is already a role with that name.");
    throw e;
  }
}

export async function deleteCustomRole(
  db: Db,
  actor: Actor,
  orgId: string,
  roleId: string,
): Promise<void> {
  if (!z.uuid().safeParse(roleId).success) throw NOT_FOUND();
  await withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await ownerOnly(tx, actor, orgId);
    const [used] = await tx
      .select({ n: count() })
      .from(memberships)
      .where(and(eq(memberships.orgId, orgId), eq(memberships.customRoleId, roleId)));
    if ((used?.n ?? 0) > 0)
      throw new AppError(
        "CONFLICT",
        `${used!.n === 1 ? "1 person has" : `${used!.n} people have`} this role. Give them another role first.`,
      );
    const gone = await tx
      .delete(customRoles)
      .where(and(eq(customRoles.orgId, orgId), eq(customRoles.id, roleId)))
      .returning({ name: customRoles.name });
    if (!gone.length) throw NOT_FOUND();
    await audit(tx, actor, orgId, "role.deleted", roleId, { name: gone[0]!.name });
  });
}

/**
 * Reads a role choice from a form ("member", "admin", … or "custom:<id>") and checks that `me`
 * may give it. Returns what to store on the membership or invitation.
 */
export async function resolveRoleChoice(
  tx: Tx,
  me: Member,
  orgId: string,
  choice: unknown,
): Promise<{ roleKey: RoleKey; customRoleId: string | null; name: string | null }> {
  const value = typeof choice === "string" ? choice : "";
  const customId = customRoleIdOf(value);
  if (customId !== null) {
    if (!z.uuid().safeParse(customId).success)
      throw new AppError("VALIDATION", "Choose a valid role.");
    const [role] = await tx
      .select({ name: customRoles.name, permissions: customRoles.permissions })
      .from(customRoles)
      .where(and(eq(customRoles.orgId, orgId), eq(customRoles.id, customId)));
    if (!role) throw new AppError("VALIDATION", "Choose a valid role.");
    const perms = cleanCustomPermissions(role.permissions);
    const allowed = me.customRole
      ? permissionsWithin(perms, me.table) // never more than their own role allows
      : canAssignCustomRole(me.roleKey, perms);
    if (!allowed) throw new AppError("FORBIDDEN", "You can't give someone that role.");
    return { roleKey: "member", customRoleId: customId, name: role.name };
  }
  if (!isRoleKey(value)) throw new AppError("VALIDATION", "Choose a valid role.");
  const allowed = me.customRole
    ? value === "member" || value === "viewer" // someone with a custom role: only the basic roles
    : canAssignRole(me.roleKey, value);
  if (!allowed) throw new AppError("FORBIDDEN", "You can't give someone that role.");
  return { roleKey: value, customRoleId: null, name: null };
}

/**
 * Can `me` change or disable this person? Owners: anyone. Admins: everyone but Owners.
 * Someone with a custom role (that lets them manage people): Members and Viewers, and people
 * whose custom role allows nothing more than their own.
 */
export async function canManagePerson(
  tx: Tx,
  me: Member,
  orgId: string,
  target: { roleKey: RoleKey; customRoleId: string | null },
): Promise<boolean> {
  if (!me.customRole) {
    if (me.roleKey === "owner") return true;
    return me.roleKey === "admin" && target.roleKey !== "owner";
  }
  if (target.roleKey === "viewer") return true;
  if (target.roleKey !== "member") return false;
  if (!target.customRoleId) return true;
  const [role] = await tx
    .select({ permissions: customRoles.permissions })
    .from(customRoles)
    .where(and(eq(customRoles.orgId, orgId), eq(customRoles.id, target.customRoleId)));
  return Boolean(role) && permissionsWithin(cleanCustomPermissions(role!.permissions), me.table);
}
