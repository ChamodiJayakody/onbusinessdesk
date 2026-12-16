import {
  createHash,
  randomBytes,
  randomInt,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import {
  auditEvents,
  customRoles,
  invitations,
  memberships,
  organizations,
  projectMembers,
  users,
  withTenant,
  type Db,
  type Tx,
} from "@obd/db";
import { isRoleKey, roleChoiceOf, type RoleKey } from "@obd/domain";
import { and, count, eq, gt, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { authorize, loadMember } from "./authorization";
import { AppError } from "./errors";
import { resolveRoleChoice } from "./custom-roles";
import { autoStartOnboarding } from "./onboarding-template-core";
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

// ---------- access code ----------
// The admin hands over a short one-time code *separately* from the link (for example on WhatsApp).
// A new person can only join with the link AND the code, so a leaked link alone is useless.
// Only a salted scrypt hash is stored. Five wrong tries lock the code until a new one is generated.

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L: easy to read out loud
const CODE_LENGTH = 8;
export const MAX_CODE_TRIES = 5;

/** "K7P4QX9M" → shown as "K7P4-QX9M". */
function makeCode() {
  let c = "";
  for (let i = 0; i < CODE_LENGTH; i++) c += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return `${c.slice(0, 4)}-${c.slice(4)}`;
}

/** Be forgiving about how it was typed: any case, spaces, dashes. */
const normalizeCode = (input: string) => input.toUpperCase().replace(/[^A-Z0-9]/g, "");

const hashCode = (input: string, invitationId: string) =>
  scryptSync(normalizeCode(input), `obd-invite-code:${invitationId}`, 32).toString("hex");

type CodeCheck = "ok" | "no_code" | "bad_code" | "locked";

const CODE_MESSAGES: Record<Exclude<CodeCheck, "ok">, string> = {
  no_code:
    "This invitation has no access code yet. Ask the person who invited you to generate one.",
  bad_code: "That code is not right. Check it and try again.",
  locked: "Too many wrong codes. Ask the person who invited you to generate a new code.",
};

/**
 * Checks the code against an invitation row that is ALREADY LOCKED (select … for update), so
 * parallel guesses are counted one after another and can't beat the limit. A wrong guess is counted
 * here and the caller must let the transaction COMMIT (return, don't throw) so the count is kept.
 * `required`: a person with no account yet must have a code; a signed-in invitee may skip it only
 * when the admin never generated one.
 */
async function checkCode(
  tx: Tx,
  inv: { id: string; codeHash: string | null; codeAttempts: number },
  code: string | undefined,
  required: boolean,
): Promise<CodeCheck> {
  if (!inv.codeHash) return required ? "no_code" : "ok";
  if (inv.codeAttempts >= MAX_CODE_TRIES) return "locked";
  const given = code ? Buffer.from(hashCode(code, inv.id), "hex") : null;
  const stored = Buffer.from(inv.codeHash, "hex");
  if (given && given.length === stored.length && timingSafeEqual(given, stored)) return "ok";
  const [row] = await tx
    .update(invitations)
    .set({ codeAttempts: sql`${invitations.codeAttempts} + 1` })
    .where(eq(invitations.id, inv.id))
    .returning({ n: invitations.codeAttempts });
  return (row?.n ?? MAX_CODE_TRIES) >= MAX_CODE_TRIES ? "locked" : "bad_code";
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
  /** A built-in role ("member", …) or one of the business's own ("custom:<id>"). */
  roleKey: z.string(),
});

export async function inviteMember(db: Db, actor: Actor, orgId: string, input: unknown) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "iam.member.invite");
    const me = (await loadMember(tx, actor, orgId))!;

    const parsed = inviteMemberInput.safeParse(input);
    if (!parsed.success) {
      throw new AppError("VALIDATION", parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const { email } = parsed.data;
    const choice = await resolveRoleChoice(tx, me, orgId, parsed.data.roleKey);
    const roleKey = choice.roleKey;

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
        .set({ status: "revoked", linkSecret: null, updatedAt: new Date() })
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
      customRoleId: choice.customRoleId,
      tokenHash: sha256(secret),
      linkSecret: secret,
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
      data: { email, roleKey, customRole: choice.name },
    });

    // The token goes in the link. Its secret is kept so the link can be copied again from the Team
    // page; joining still needs the one-time access code, which is only stored hashed.
    return { invitationId, token: `${orgId}.${invitationId}.${secret}`, expiresAt };
  });
}

// ---------- list / revoke ----------

export type MemberRow = {
  userId: string;
  email: string;
  fullName: string | null;
  roleKey: string;
  /** Their custom role, if they have one (its name is shown instead of "Member"). */
  customRoleId: string | null;
  roleName: string | null;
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
        customRoleId: memberships.customRoleId,
        roleName: customRoles.name,
        status: memberships.status,
      })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .leftJoin(customRoles, eq(customRoles.id, memberships.customRoleId))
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
        roleName: customRoles.name,
        expiresAt: invitations.expiresAt,
        linkSecret: invitations.linkSecret,
        hasCode: sql<boolean>`${invitations.codeHash} is not null`,
        codeLocked: sql<boolean>`${invitations.codeAttempts} >= ${MAX_CODE_TRIES}`,
      })
      .from(invitations)
      .leftJoin(customRoles, eq(customRoles.id, invitations.customRoleId))
      .where(
        and(
          eq(invitations.orgId, orgId),
          eq(invitations.status, "pending"),
          gt(invitations.expiresAt, sql`now()`),
        ),
      )
      .orderBy(invitations.createdAt)
      .then((rows) =>
        rows.map(({ linkSecret, ...r }) => ({
          ...r,
          // null for invitations made before links were kept: the admin can make a new link
          token: linkSecret ? `${orgId}.${r.id}.${linkSecret}` : null,
        })),
      );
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
      .set({ status: "revoked", linkSecret: null, updatedAt: new Date() })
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

/**
 * Makes a fresh one-time code for a pending invitation (replacing any earlier one, which stops
 * working). The code is returned ONCE here for the admin to hand over; only a hash is stored.
 */
export async function generateInvitationCode(
  db: Db,
  actor: Actor,
  orgId: string,
  invitationId: string,
) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "iam.member.invite");
    const me = (await loadMember(tx, actor, orgId))!;
    if (!z.uuid().safeParse(invitationId).success)
      throw new AppError("NOT_FOUND", "Invitation not found.");

    const [inv] = await tx
      .select({
        email: invitations.email,
        roleKey: invitations.roleKey,
        customRoleId: invitations.customRoleId,
      })
      .from(invitations)
      .where(
        and(
          eq(invitations.id, invitationId),
          eq(invitations.orgId, orgId),
          eq(invitations.status, "pending"),
          gt(invitations.expiresAt, sql`now()`),
        ),
      )
      .for("update");
    if (!inv) throw new AppError("NOT_FOUND", "Invitation not found, expired or already used.");
    // same rule as inviting: you can't hand out access to a role you couldn't give
    await resolveRoleChoice(
      tx,
      me,
      orgId,
      inv.customRoleId ? roleChoiceOf(inv.customRoleId) : inv.roleKey,
    );

    const code = makeCode();
    await tx
      .update(invitations)
      .set({
        codeHash: hashCode(code, invitationId),
        codeAttempts: 0,
        codeGeneratedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(invitations.id, invitationId));
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "member.invite_code_generated",
      entityType: "invitation",
      entityId: invitationId,
      data: { email: inv.email },
    });
    return { code, email: inv.email };
  });
}

/**
 * Makes a new link for a pending invitation (the old link stops working). For invitations made
 * before links were kept, or when a link was sent to the wrong place.
 */
export async function renewInvitationLink(
  db: Db,
  actor: Actor,
  orgId: string,
  invitationId: string,
): Promise<{ token: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "iam.member.invite");
    const secret = randomBytes(32).toString("base64url");
    const [inv] = await tx
      .update(invitations)
      .set({ tokenHash: sha256(secret), linkSecret: secret, updatedAt: new Date() })
      .where(
        and(
          eq(invitations.id, invitationId),
          eq(invitations.orgId, orgId),
          eq(invitations.status, "pending"),
        ),
      )
      .returning({ id: invitations.id });
    if (!inv) throw new AppError("NOT_FOUND", "That invitation is no longer pending.");
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "member.invitation_link_renewed",
      entityType: "invitation",
      entityId: invitationId,
      data: {},
    });
    return { token: `${orgId}.${invitationId}.${secret}` };
  });
}

// ---------- accept ----------

export type InvitePreview =
  | {
      status: "ok";
      orgName: string;
      roleKey: RoleKey;
      /** The business's own role they are invited with, if any. */
      roleName: string | null;
      email: string;
      needsCode: boolean;
    }
  | { status: "invalid" | "expired" | "used" | "wrong_email"; email?: string };

/** `actor` null = someone with no account yet (the join page); any email is then accepted here. */
async function readInvite(tx: Tx, actor: Actor | null, token: string, lock = false) {
  const t = parseToken(token);
  if (!t) return { preview: { status: "invalid" } as InvitePreview };
  const query = tx
    .select()
    .from(invitations)
    .where(and(eq(invitations.id, t.invitationId), eq(invitations.orgId, t.orgId)))
    .limit(1);
  // lock the row so parallel code guesses are counted one at a time
  const [inv] = await (lock ? query.for("update") : query);
  if (!inv || !secretMatches(t.secret, inv.tokenHash) || !isRoleKey(inv.roleKey)) {
    return { preview: { status: "invalid" } as InvitePreview };
  }
  if (inv.status !== "pending") return { preview: { status: "used" } as InvitePreview };
  if (inv.expiresAt <= new Date()) return { preview: { status: "expired" } as InvitePreview };
  if (actor && inv.email !== actor.email.trim().toLowerCase()) {
    return { preview: { status: "wrong_email", email: inv.email } as InvitePreview };
  }
  const [org] = await tx
    .select({ name: organizations.name })
    .from(organizations)
    .where(eq(organizations.id, t.orgId));
  const [custom] = inv.customRoleId
    ? await tx
        .select({ name: customRoles.name })
        .from(customRoles)
        .where(eq(customRoles.id, inv.customRoleId))
    : [];
  return {
    inv,
    orgId: t.orgId,
    preview: {
      status: "ok",
      orgName: org?.name ?? "",
      roleKey: inv.roleKey,
      roleName: custom?.name ?? null,
      email: inv.email,
      needsCode: inv.codeHash !== null,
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
 * Accept: the logged-in person must be the invited email. If the admin generated a code, the right
 * code is needed too. Creates their profile (if new) and membership, marks the invitation used, and
 * records it. Returns the org id to switch to.
 */
export async function acceptInvitation(
  db: Db,
  actor: Actor,
  token: string,
  code?: string,
): Promise<{ orgId: string }> {
  const orgId = orgIdFromToken(token);
  if (!orgId) throw new AppError("NOT_FOUND", "This invitation link is not valid.");
  const result = await withTenant(
    db,
    { orgId, userId: actor.userId },
    async (tx): Promise<{ error: string } | { orgId: string }> => {
      const r = await readInvite(tx, actor, token, true);
      const messages: Record<string, string> = {
        invalid: "This invitation link is not valid.",
        used: "This invitation has already been used or cancelled.",
        expired: "This invitation has expired. Ask for a new one.",
        wrong_email:
          "This invitation was sent to a different email address. Sign in with that email.",
      };
      if (r.preview.status !== "ok" || !r.inv) {
        return { error: messages[r.preview.status] ?? "Invalid invitation." };
      }
      const inv = r.inv;

      // A wrong code is counted, so this branch RETURNS (commits the count) instead of throwing.
      const check = await checkCode(tx, inv, code, false);
      if (check !== "ok") return { error: CODE_MESSAGES[check] };

      await tx
        .insert(users)
        .values({ id: actor.userId, email: actor.email, fullName: actor.name ?? null })
        .onConflictDoUpdate({
          target: users.id,
          set: {
            email: actor.email,
            fullName: sql`coalesce(${users.fullName}, excluded.full_name)`,
            updatedAt: new Date(),
          },
        });

      const [existing] = await tx
        .select({ status: memberships.status })
        .from(memberships)
        .where(and(eq(memberships.orgId, orgId), eq(memberships.userId, actor.userId)));
      if (existing?.status === "disabled") {
        throw new AppError("FORBIDDEN", "Your access to this business was removed. Ask the Owner.");
      }
      if (!existing) {
        await tx.insert(memberships).values({
          orgId,
          userId: actor.userId,
          roleKey: inv.roleKey,
          customRoleId: inv.customRoleId,
        });
        await autoStartOnboarding(tx, orgId, actor.userId);
      }

      await tx
        .update(invitations)
        .set({
          status: "accepted",
          acceptedBy: actor.userId,
          linkSecret: null,
          updatedAt: new Date(),
        })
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
    },
  );
  if ("error" in result) throw new AppError("FORBIDDEN", result.error);
  return { orgId: result.orgId };
}

// ---------- join (a person with no account yet) ----------

export type JoinCheck =
  | { status: "ok"; orgName: string; roleKey: RoleKey; roleName: string | null; email: string }
  | { status: "invalid" | "expired" | "used" | "no_code" | "bad_code" | "locked"; message: string };

const NIL_USER = "00000000-0000-0000-0000-000000000000";

/**
 * For the join page, BEFORE the person has an account: is this link plus code right? A code is
 * required here, because without email confirmation the link alone doesn't prove who is holding it.
 * Changes nothing except counting a wrong guess.
 */
export async function verifyJoinCode(db: Db, token: string, code: string): Promise<JoinCheck> {
  const orgId = orgIdFromToken(token);
  if (!orgId) return { status: "invalid", message: "This invitation link is not valid." };
  return withTenant(db, { orgId, userId: NIL_USER }, async (tx): Promise<JoinCheck> => {
    const r = await readInvite(tx, null, token, true);
    if (r.preview.status !== "ok" || !r.inv) {
      const messages = {
        invalid: "This invitation link is not valid. Check you copied the whole link.",
        used: "This invitation has already been used or was cancelled.",
        expired: "This invitation has expired. Ask the person who invited you for a new one.",
      } as const;
      const status: keyof typeof messages =
        r.preview.status === "used" || r.preview.status === "expired"
          ? r.preview.status
          : "invalid";
      return { status, message: messages[status] };
    }
    const check = await checkCode(tx, r.inv, code, true);
    if (check !== "ok") return { status: check, message: CODE_MESSAGES[check] };
    return {
      status: "ok",
      orgName: r.preview.orgName,
      roleKey: r.preview.roleKey,
      roleName: r.preview.roleName,
      email: r.preview.email,
    };
  });
}

/**
 * What an invitation email needs: who it's for, the role, the link, the business and who sent
 * it. Only for people who may invite. The code is not here: it is made fresh for each email.
 */
export async function invitationForEmail(
  db: Db,
  actor: Actor,
  orgId: string,
  invitationId: string,
): Promise<{
  email: string;
  roleKey: string;
  roleName: string | null;
  expiresAt: Date;
  token: string | null;
  businessName: string;
  inviterName: string;
}> {
  const { pending } = await listPendingInvitations(db, actor, orgId);
  const inv = pending.find((p) => p.id === invitationId);
  if (!inv) throw new AppError("NOT_FOUND", "Invitation not found.");
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const [org] = await tx
      .select({ name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, orgId));
    const [me] = await tx
      .select({ name: users.fullName, email: users.email })
      .from(users)
      .where(eq(users.id, actor.userId));
    return {
      email: inv.email,
      roleKey: inv.roleKey,
      roleName: inv.roleName,
      expiresAt: inv.expiresAt,
      token: inv.token,
      businessName: org?.name ?? "",
      inviterName: me?.name?.trim() || actor.name || me?.email || actor.email,
    };
  });
}
