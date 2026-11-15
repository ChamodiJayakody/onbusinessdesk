import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import {
  auditEvents,
  invitations,
  memberships,
  organizations,
  projectMembers,
  users,
  withTenant,
  type Db,
  type Tx,
} from "@obd/db";
import { canAssignRole, isRoleKey, ROLE_KEYS, type RoleKey } from "@obd/domain";
import { and, count, eq, gt, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { authorize, loadMember } from "./authorization";
import { AppError } from "./errors";
import type { Actor } from "./organizations";

const INVITE_DAYS = 7;

// ---------- token helpers ----------
// Token = "<orgId>.<invitationId>.<secret>". Only sha256(secret) is stored in the database.

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

function parseToken(token: string) {
  const [orgId, invitationId, secret, ...rest] = token.split(".");
  const uuid = z.uuid();
  if (
    rest.length ||
    !secret ||
    !uuid.safeParse(orgId).success ||
    !uuid.safeParse(invitationId).success
  ) {
    return null;
  }
  return { orgId: orgId!, invitationId: invitationId!, secret };
}

function secretMatches(secret: string, storedHash: string) {
  const a = Buffer.from(sha256(secret), "hex");
  const b = Buffer.from(storedHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

// ---------- seats ----------

/** Seats used = active members + pending invitations that haven't expired (Blueprint §7.3). */
export async function seatsUsed(tx: Tx, orgId: string): Promise<number> {
  const [m] = await tx
    .select({ n: count() })
    .from(memberships)
    .where(and(eq(memberships.orgId, orgId), eq(memberships.status, "active")));
  const [i] = await tx
    .select({ n: count() })
    .from(invitations)
    .where(
      and(
        eq(invitations.orgId, orgId),
        eq(invitations.status, "pending"),
        gt(invitations.expiresAt, sql`now()`),
      ),
    );
  return (m?.n ?? 0) + (i?.n ?? 0);
}

// ---------- invite ----------

export const inviteMemberInput = z.object({
  email: z.email("Enter a valid email address").transform((e) => e.trim().toLowerCase()),
  roleKey: z.enum(ROLE_KEYS),
});

export async function inviteMember(db: Db, actor: Actor, orgId: string, input: unknown) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "iam.member.invite");
    const me = (await loadMember(tx, actor, orgId))!;

    const parsed = inviteMemberInput.safeParse(input);
    if (!parsed.success) {
      throw new AppError("VALIDATION", parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const { email, roleKey } = parsed.data;
    if (!canAssignRole(me.roleKey, roleKey)) {
      throw new AppError("FORBIDDEN", "You can't give someone that role.");
    }

    const [existing] = await tx
      .select({ id: memberships.id, status: memberships.status })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.orgId, orgId), sql`lower(${users.email}) = ${email}`))
      .limit(1);
    if (existing?.status === "disabled") {
      throw new AppError(
        "CONFLICT",
        "That person is a disabled member. Re-enable them on the Team page.",
      );
    }
    if (existing) throw new AppError("CONFLICT", "That person is already a member.");

    // Lock the organisation row: concurrent invites for the same business wait here,
    // so two people can never take the last seat at the same time.
    const [org] = await tx
      .select({ seatLimit: organizations.seatLimit })
      .from(organizations)
      .where(eq(organizations.id, orgId))
      .for("update");
    if (!org) throw new AppError("NOT_FOUND", "Business not found.");

    const [pending] = await tx
      .select({ id: invitations.id, expiresAt: invitations.expiresAt })
      .from(invitations)
      .where(
        and(
          eq(invitations.orgId, orgId),
          eq(invitations.email, email),
          eq(invitations.status, "pending"),
        ),
      )
      .limit(1);
    if (pending && pending.expiresAt > new Date()) {
      throw new AppError("CONFLICT", "That person already has a pending invitation.");
    }
    if (pending) {
      // an old expired invitation: retire it so a new one can be sent
      await tx
        .update(invitations)
        .set({ status: "revoked", updatedAt: new Date() })
        .where(eq(invitations.id, pending.id));
    }

    const used = await seatsUsed(tx, orgId);
    if (used >= org.seatLimit) {
      throw new AppError(
        "CONFLICT",
        `All ${org.seatLimit} seats are in use. Remove someone or cancel an invitation first.`,
      );
    }

    const invitationId = randomUUID();
    const secret = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000);
    await tx.insert(invitations).values({
      id: invitationId,
      orgId,
      email,
      roleKey,
      tokenHash: sha256(secret),
      invitedBy: actor.userId,
      expiresAt,
    });
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "member.invited",
      entityType: "invitation",
      entityId: invitationId,
      data: { email, roleKey },
    });

    // The raw token is returned ONCE so it can be put in a link. It is never stored.
    return { invitationId, token: `${orgId}.${invitationId}.${secret}`, expiresAt };
  });
}

// ---------- list / revoke ----------

export type MemberRow = {
  userId: string;
  email: string;
  fullName: string | null;
  roleKey: string;
  status: string;
};

/** People in the business. With PROJ scope (Members, Viewers): yourself and the people on your projects. */
export async function listMembers(db: Db, actor: Actor, orgId: string): Promise<MemberRow[]> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const scope = await authorize(tx, actor, orgId, "iam.member.read");
    const rows = await tx
      .select({
        userId: users.id,
        email: users.email,
        fullName: users.fullName,
        roleKey: memberships.roleKey,
        status: memberships.status,
      })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(eq(memberships.orgId, orgId))
      .orderBy(memberships.createdAt);
    if (scope === "ALL") return rows;
    const mine = await tx
      .select({ projectId: projectMembers.projectId })
      .from(projectMembers)
      .where(and(eq(projectMembers.orgId, orgId), eq(projectMembers.userId, actor.userId)));
    const teammates = mine.length
      ? await tx
          .select({ userId: projectMembers.userId })
          .from(projectMembers)
          .where(
            inArray(
              projectMembers.projectId,
              mine.map((m) => m.projectId),
            ),
          )
      : [];
    const visible = new Set([actor.userId, ...teammates.map((t) => t.userId)]);
    return rows.filter((r) => visible.has(r.userId));
  });
}

export async function listPendingInvitations(db: Db, actor: Actor, orgId: string) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "iam.member.invite");
    const [org] = await tx
      .select({ seatLimit: organizations.seatLimit })
      .from(organizations)
      .where(eq(organizations.id, orgId));
    const pending = await tx
      .select({
        id: invitations.id,
        email: invitations.email,
        roleKey: invitations.roleKey,
        expiresAt: invitations.expiresAt,
      })
      .from(invitations)
      .where(
        and(
          eq(invitations.orgId, orgId),
          eq(invitations.status, "pending"),
          gt(invitations.expiresAt, sql`now()`),
        ),
      )
      .orderBy(invitations.createdAt);
    return { pending, seatsUsed: await seatsUsed(tx, orgId), seatLimit: org?.seatLimit ?? 0 };
  });
}

export async function revokeInvitation(db: Db, actor: Actor, orgId: string, invitationId: string) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "iam.member.revoke_invite");
    if (!z.uuid().safeParse(invitationId).success)
      throw new AppError("NOT_FOUND", "Invitation not found.");
    const done = await tx
      .update(invitations)
      .set({ status: "revoked", updatedAt: new Date() })
      .where(
        and(
          eq(invitations.id, invitationId),
          eq(invitations.orgId, orgId),
          eq(invitations.status, "pending"),
        ),
      )
      .returning({ email: invitations.email });
    if (!done[0]) throw new AppError("NOT_FOUND", "Invitation not found or already used.");
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "member.invite_revoked",
      entityType: "invitation",
      entityId: invitationId,
      data: { email: done[0].email },
    });
  });
}

// ---------- accept ----------

export type InvitePreview =
  | { status: "ok"; orgName: string; roleKey: RoleKey; email: string }
  | { status: "invalid" | "expired" | "used" | "wrong_email"; email?: string };

async function readInvite(tx: Tx, actor: Actor, token: string) {
  const t = parseToken(token);
  if (!t) return { preview: { status: "invalid" } as InvitePreview };
  const [inv] = await tx
    .select()
    .from(invitations)
    .where(and(eq(invitations.id, t.invitationId), eq(invitations.orgId, t.orgId)))
    .limit(1);
  if (!inv || !secretMatches(t.secret, inv.tokenHash) || !isRoleKey(inv.roleKey)) {
    return { preview: { status: "invalid" } as InvitePreview };
  }
  if (inv.status !== "pending") return { preview: { status: "used" } as InvitePreview };
  if (inv.expiresAt <= new Date()) return { preview: { status: "expired" } as InvitePreview };
  if (inv.email !== actor.email.trim().toLowerCase()) {
    return { preview: { status: "wrong_email", email: inv.email } as InvitePreview };
  }
  const [org] = await tx
    .select({ name: organizations.name })
    .from(organizations)
    .where(eq(organizations.id, t.orgId));
  return {
    inv,
    orgId: t.orgId,
    preview: {
      status: "ok",
      orgName: org?.name ?? "",
      roleKey: inv.roleKey,
      email: inv.email,
    } as InvitePreview,
  };
}

function orgIdFromToken(token: string) {
  return parseToken(token)?.orgId ?? null;
}

/** For the accept page: what is this invitation, and can this person accept it? Changes nothing. */
export async function previewInvitation(
  db: Db,
  actor: Actor,
  token: string,
): Promise<InvitePreview> {
  const orgId = orgIdFromToken(token);
  if (!orgId) return { status: "invalid" };
  return withTenant(
    db,
    { orgId, userId: actor.userId },
    async (tx) => (await readInvite(tx, actor, token)).preview,
  );
}

/**
 * Accept: the logged-in person must be the invited email. Creates their profile (if new) and membership,
 * marks the invitation used, and records it. Returns the org id to switch to.
 */
export async function acceptInvitation(
  db: Db,
  actor: Actor,
  token: string,
): Promise<{ orgId: string }> {
  const orgId = orgIdFromToken(token);
  if (!orgId) throw new AppError("NOT_FOUND", "This invitation link is not valid.");
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const r = await readInvite(tx, actor, token);
    const messages: Record<string, string> = {
      invalid: "This invitation link is not valid.",
      used: "This invitation has already been used or cancelled.",
      expired: "This invitation has expired. Ask for a new one.",
      wrong_email:
        "This invitation was sent to a different email address. Sign in with that email.",
    };
    if (r.preview.status !== "ok" || !r.inv) {
      throw new AppError("FORBIDDEN", messages[r.preview.status] ?? "Invalid invitation.");
    }
    const inv = r.inv;

    await tx
      .insert(users)
      .values({ id: actor.userId, email: actor.email })
      .onConflictDoUpdate({ target: users.id, set: { email: actor.email, updatedAt: new Date() } });

    const [existing] = await tx
      .select({ status: memberships.status })
      .from(memberships)
      .where(and(eq(memberships.orgId, orgId), eq(memberships.userId, actor.userId)));
    if (existing?.status === "disabled") {
      throw new AppError("FORBIDDEN", "Your access to this business was removed. Ask the Owner.");
    }
    if (!existing) {
      await tx.insert(memberships).values({ orgId, userId: actor.userId, roleKey: inv.roleKey });
    }

    await tx
      .update(invitations)
      .set({ status: "accepted", acceptedBy: actor.userId, updatedAt: new Date() })
      .where(eq(invitations.id, inv.id));
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "member.joined",
      entityType: "invitation",
      entityId: inv.id,
      data: { roleKey: inv.roleKey },
    });
    return { orgId };
  });
}
