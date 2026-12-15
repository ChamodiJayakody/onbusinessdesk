import { memberships, users, withTenant, type Db, type Tx } from "@obd/db";
import { and, eq, isNotNull, or, sql } from "drizzle-orm";
import { checkLogoDataUrl } from "@obd/domain";
import { authorize } from "./authorization";
import { AppError } from "./errors";
import { isUuid } from "./input";
import type { Actor } from "./organizations";

/**
 * Profile photos across the team.
 *  - a person's own photo (set on My profile) always wins: it is theirs, in every business
 *  - a business can add a photo for someone who has none (Team & access, `iam.member.change_role`);
 *    it is kept on their membership, so it only shows in that business
 *  - anyone in the business sees teammates' photos; the database rules hide people outside it
 */

const shownPhoto = sql<string | null>`coalesce(${users.avatarPng}, ${memberships.photoPng})`;

/** A short version for every teammate with a photo, so a changed photo gets a new URL. */
export async function teamPhotoVersions(
  db: Db,
  actor: Actor,
  orgId: string,
): Promise<Record<string, string>> {
  return withTenant(db, { orgId, userId: actor.userId }, (tx) => photoVersionsIn(tx, orgId));
}

/** The same, inside a transaction already set to the business (used by the page loader). */
export async function photoVersionsIn(tx: Tx, orgId: string): Promise<Record<string, string>> {
  const rows = await tx
    .select({
      userId: memberships.userId,
      version: sql<string>`left(md5(${shownPhoto}), 10)`,
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(
      and(
        eq(memberships.orgId, orgId),
        or(isNotNull(users.avatarPng), isNotNull(memberships.photoPng)),
      ),
    );
  return Object.fromEntries(rows.map((r) => [r.userId, r.version]));
}

/** The photo shown for one teammate (a PNG data URL), or null. */
export async function getTeamPhoto(
  db: Db,
  actor: Actor,
  orgId: string,
  userId: string,
): Promise<string | null> {
  if (!isUuid(userId)) return null;
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const [row] = await tx
      .select({ photo: shownPhoto })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.orgId, orgId), eq(memberships.userId, userId)));
    return row?.photo ?? null;
  });
}

/** Whether the person has a photo of their own (then the business's photo isn't shown). */
export async function memberPhotoState(
  db: Db,
  actor: Actor,
  orgId: string,
  userId: string,
): Promise<{ ownPhoto: boolean; businessPhoto: boolean }> {
  if (!isUuid(userId)) throw new AppError("NOT_FOUND", "That person isn't in this business.");
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const [row] = await tx
      .select({
        own: sql<boolean>`${users.avatarPng} is not null`,
        business: sql<boolean>`${memberships.photoPng} is not null`,
      })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.orgId, orgId), eq(memberships.userId, userId)));
    if (!row) throw new AppError("NOT_FOUND", "That person isn't in this business.");
    return { ownPhoto: row.own, businessPhoto: row.business };
  });
}

/** Adds, replaces or removes the photo this business keeps for a teammate. */
export async function setMemberPhoto(
  db: Db,
  actor: Actor,
  orgId: string,
  userId: string,
  photoPng: string | null,
): Promise<void> {
  const value = photoPng?.trim() || null;
  if (value) {
    const check = checkLogoDataUrl(value);
    if (!check.ok) throw new AppError("VALIDATION", check.reason.replace("logo", "photo"));
  }
  if (!isUuid(userId)) throw new AppError("NOT_FOUND", "That person isn't in this business.");
  await withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "iam.member.change_role");
    const updated = await tx
      .update(memberships)
      .set({ photoPng: value, updatedAt: new Date() })
      .where(and(eq(memberships.orgId, orgId), eq(memberships.userId, userId)))
      .returning({ id: memberships.id });
    if (updated.length === 0)
      throw new AppError("NOT_FOUND", "That person isn't in this business.");
  });
}
