import {
  auditEvents,
  memberPermissionGrants,
  memberships,
  organizations,
  withTenant,
  type Db,
  type Tx,
} from "@obd/db";
import {
  isPermissionKey,
  isRoleKey,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  type PermissionKey,
  type RoleKey,
} from "@obd/domain";
import { and, count, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { authorize, AUTHZ_OPTIONS, loadMember, type Member } from "./authorization";
import { canManagePerson, resolveRoleChoice } from "./custom-roles";
import { AppError } from "./errors";
import { seatsUsed } from "./invitations";
import type { Actor } from "./organizations";

// ---------- helpers ----------

/**
 * Locks the business row for the rest of the transaction. Every team change takes this lock first,
 * so two changes at the same moment run one after the other (seat counts and the
 * "at least one Owner" rule can then never be broken by a race).
 */
async function lockOrg(tx: Tx, orgId: string) {
  const [org] = await tx
    .select({ seatLimit: organizations.seatLimit })
    .from(organizations)
    .where(eq(organizations.id, orgId))
    .for("update");
  if (!org) throw new AppError("NOT_FOUND", "Business not found.");
  return org;
}

async function loadTarget(tx: Tx, orgId: string, userId: string) {
  if (!z.uuid().safeParse(userId).success) throw new AppError("NOT_FOUND", "Member not found.");
  const [m] = await tx
    .select({
      roleKey: memberships.roleKey,
      status: memberships.status,
      customRoleId: memberships.customRoleId,
    })
    .from(memberships)
    .where(and(eq(memberships.orgId, orgId), eq(memberships.userId, userId)))
    .limit(1);
  if (!m || !isRoleKey(m.roleKey)) throw new AppError("NOT_FOUND", "Member not found.");
  return { roleKey: m.roleKey, status: m.status, customRoleId: m.customRoleId };
}

async function activeOwnerCount(tx: Tx, orgId: string) {
  const [r] = await tx
    .select({ n: count() })
    .from(memberships)
    .where(
      and(
        eq(memberships.orgId, orgId),
        eq(memberships.roleKey, "owner"),
        eq(memberships.status, "active"),
      ),
    );
  return r?.n ?? 0;
}

/** Owners can manage anyone. Admins everyone except Owners (Blueprint §4.1). See canManagePerson. */
async function assertCanManage(
  tx: Tx,
  me: Member,
  orgId: string,
  target: { roleKey: RoleKey; customRoleId: string | null },
) {
  if (await canManagePerson(tx, me, orgId, target)) return;
  throw new AppError(
    "FORBIDDEN",
    target.roleKey === "owner"
      ? "Only an Owner can change another Owner."
      : "You can't change this person's access.",
  );
}

const LAST_OWNER =
  "A business must always have at least one Owner. Make someone else an Owner first.";

/** Permissions the Owner may switch on for someone with this role (the GRANT cells of the sheet). */
export function grantablePermissions(roleKey: RoleKey): PermissionKey[] {
  return (Object.keys(ROLE_PERMISSIONS[roleKey]) as PermissionKey[]).filter(
    (key) =>
      ROLE_PERMISSIONS[roleKey][key] === "GRANT" &&
      (PERMISSIONS[key].phase === "pilot" || AUTHZ_OPTIONS.phase2Enabled),
  );
}

// ---------- change role ----------

/** `roleKey` is a built-in role ("member", …) or one of the business's own ("custom:<id>"). */
export const changeMemberRoleInput = z.object({ roleKey: z.string() });

export async function changeMemberRole(
  db: Db,
  actor: Actor,
  orgId: string,
  targetUserId: string,
  input: unknown,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await lockOrg(tx, orgId);
    await authorize(tx, actor, orgId, "iam.member.change_role");
    const me = (await loadMember(tx, actor, orgId))!;

    const parsed = changeMemberRoleInput.safeParse(input);
    if (!parsed.success) throw new AppError("VALIDATION", "Choose a valid role.");
    const target = await loadTarget(tx, orgId, targetUserId);
    await assertCanManage(tx, me, orgId, target);
    const choice = await resolveRoleChoice(tx, me, orgId, parsed.data.roleKey);
    const newRole = choice.roleKey;
    if (target.roleKey === newRole && target.customRoleId === choice.customRoleId) return;

    if (
      target.roleKey === "owner" &&
      target.status === "active" &&
      (await activeOwnerCount(tx, orgId)) <= 1
    ) {
      throw new AppError("CONFLICT", LAST_OWNER);
    }

    await tx
      .update(memberships)
      .set({ roleKey: newRole, customRoleId: choice.customRoleId, updatedAt: new Date() })
      .where(and(eq(memberships.orgId, orgId), eq(memberships.userId, targetUserId)));

    // Extra permissions that the new role doesn't offer are removed, so they can't come back later.
    // A custom role has none: what it allows is set on the role itself.
    const keep = new Set<string>(choice.customRoleId ? [] : grantablePermissions(newRole));
    const grants = await tx
      .select({ id: memberPermissionGrants.id, key: memberPermissionGrants.permissionKey })
      .from(memberPermissionGrants)
      .where(
        and(
          eq(memberPermissionGrants.orgId, orgId),
          eq(memberPermissionGrants.userId, targetUserId),
        ),
      );
    const stale = grants.filter((g) => !keep.has(g.key)).map((g) => g.id);
    if (stale.length)
      await tx.delete(memberPermissionGrants).where(inArray(memberPermissionGrants.id, stale));

    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "member.role_changed",
      entityType: "user",
      entityId: targetUserId,
      data: {
        from: target.roleKey,
        to: newRole,
        customRole: choice.name,
        grantsRemoved: stale.length,
      },
    });
  });
}

// ---------- disable / re-enable ----------

/** Disabling frees the person's seat and removes their access at once. Their past work and history stay. */
export async function setMemberStatus(
  db: Db,
  actor: Actor,
  orgId: string,
  targetUserId: string,
  status: unknown,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const org = await lockOrg(tx, orgId);
    await authorize(tx, actor, orgId, "iam.member.disable");
    const me = (await loadMember(tx, actor, orgId))!;

    const parsed = z.enum(["active", "disabled"]).safeParse(status);
    if (!parsed.success) throw new AppError("VALIDATION", "Invalid status.");
    const newStatus = parsed.data;

    const target = await loadTarget(tx, orgId, targetUserId);
    await assertCanManage(tx, me, orgId, target);
    if (target.status === newStatus) return;

    if (newStatus === "disabled") {
      if (targetUserId === actor.userId) {
        throw new AppError("CONFLICT", "You can't disable your own account.");
      }
      if (target.roleKey === "owner" && (await activeOwnerCount(tx, orgId)) <= 1) {
        throw new AppError("CONFLICT", LAST_OWNER);
      }
      await tx
        .delete(memberPermissionGrants)
        .where(
          and(
            eq(memberPermissionGrants.orgId, orgId),
            eq(memberPermissionGrants.userId, targetUserId),
          ),
        );
    } else if ((await seatsUsed(tx, orgId)) >= org.seatLimit) {
      throw new AppError(
        "CONFLICT",
        `All ${org.seatLimit} seats are in use. Free a seat before re-enabling this person.`,
      );
    }

    await tx
      .update(memberships)
      .set({ status: newStatus, updatedAt: new Date() })
      .where(and(eq(memberships.orgId, orgId), eq(memberships.userId, targetUserId)));

    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: newStatus === "disabled" ? "member.disabled" : "member.enabled",
      entityType: "user",
      entityId: targetUserId,
      data: { roleKey: target.roleKey },
    });
  });
}

// ---------- extra permissions (GRANT) ----------

/** Owner switches an extra permission on or off for one person, e.g. AI CFO for a Finance Manager. */
export async function setPermissionGrant(
  db: Db,
  actor: Actor,
  orgId: string,
  targetUserId: string,
  permissionKey: string,
  granted: boolean,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await lockOrg(tx, orgId);
    await authorize(tx, actor, orgId, "iam.permission.grant_sensitive");

    const target = await loadTarget(tx, orgId, targetUserId);
    if (target.status !== "active") throw new AppError("CONFLICT", "That member is disabled.");
    if (
      target.customRoleId ||
      !isPermissionKey(permissionKey) ||
      !grantablePermissions(target.roleKey).includes(permissionKey)
    ) {
      throw new AppError(
        "VALIDATION",
        "That permission can't be granted to someone with this role.",
      );
    }

    if (granted) {
      await tx
        .insert(memberPermissionGrants)
        .values({ orgId, userId: targetUserId, permissionKey, grantedBy: actor.userId })
        .onConflictDoNothing();
    } else {
      await tx
        .delete(memberPermissionGrants)
        .where(
          and(
            eq(memberPermissionGrants.orgId, orgId),
            eq(memberPermissionGrants.userId, targetUserId),
            eq(memberPermissionGrants.permissionKey, permissionKey),
          ),
        );
    }

    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: granted ? "member.permission_granted" : "member.permission_revoked",
      entityType: "user",
      entityId: targetUserId,
      data: { permissionKey },
    });
  });
}

/** Which extra permissions each member currently has (Owner only). */
export async function listMemberGrants(
  db: Db,
  actor: Actor,
  orgId: string,
): Promise<Record<string, PermissionKey[]>> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "iam.permission.grant_sensitive");
    const rows = await tx
      .select({ userId: memberPermissionGrants.userId, key: memberPermissionGrants.permissionKey })
      .from(memberPermissionGrants)
      .where(eq(memberPermissionGrants.orgId, orgId));
    const out: Record<string, PermissionKey[]> = {};
    for (const r of rows) if (isPermissionKey(r.key)) (out[r.userId] ??= []).push(r.key);
    return out;
  });
}
