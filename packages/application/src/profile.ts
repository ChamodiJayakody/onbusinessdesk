import { customRoles, memberships, organizations, users, withTenant, type Db } from "@obd/db";
import { and, asc, eq, sql } from "drizzle-orm";
import { checkLogoDataUrl } from "@obd/domain";
import { z } from "zod";
import { AppError } from "./errors";
import { parseInput } from "./input";
import type { Actor } from "./organizations";

/**
 * The signed-in person's own profile: their name, email and the businesses they belong to.
 * It isn't tied to one business, so it runs without a current business (org) and the
 * database rules only let a person read and change their own user row.
 */

export type MyBusiness = {
  id: string;
  name: string;
  roleKey: string;
  roleName: string | null;
  joinedAt: Date;
};

export type MyProfile = {
  email: string;
  fullName: string | null;
  /** "MM-DD" or null. */
  birthday: string | null;
  showBirthday: boolean;
  /** Gets the morning email (when the business sends email). */
  dailyEmail: boolean;
  memberSince: Date | null; // null until the first business is created or joined
  businesses: MyBusiness[];
};

export async function getMyProfile(db: Db, actor: Actor): Promise<MyProfile> {
  return withTenant(db, { orgId: null, userId: actor.userId }, async (tx) => {
    const [me] = await tx
      .select({
        email: users.email,
        fullName: users.fullName,
        createdAt: users.createdAt,
        birthMonth: users.birthMonth,
        birthDay: users.birthDay,
        showBirthday: users.showBirthday,
        dailyEmail: users.dailyEmail,
      })
      .from(users)
      .where(eq(users.id, actor.userId));
    const businesses = await tx
      .select({
        id: organizations.id,
        name: organizations.name,
        roleKey: memberships.roleKey,
        roleName: customRoles.name,
        joinedAt: memberships.createdAt,
      })
      .from(memberships)
      .innerJoin(organizations, eq(organizations.id, memberships.orgId))
      .leftJoin(customRoles, eq(customRoles.id, memberships.customRoleId))
      .where(and(eq(memberships.userId, actor.userId), eq(memberships.status, "active")))
      .orderBy(asc(memberships.createdAt));
    return {
      email: me?.email ?? actor.email,
      fullName: me?.fullName ?? null,
      birthday:
        me?.birthMonth && me.birthDay
          ? `${String(me.birthMonth).padStart(2, "0")}-${String(me.birthDay).padStart(2, "0")}`
          : null,
      showBirthday: me?.showBirthday ?? false,
      dailyEmail: me?.dailyEmail ?? true,
      memberSince: me?.createdAt ?? null,
      businesses,
    };
  });
}

export const profileInput = z.object({
  // empty clears the name; otherwise 2–80 characters
  fullName: z
    .string()
    .trim()
    .max(80, "Keep your name under 80 characters")
    .refine((v) => v === "" || v.length >= 2, "Enter at least 2 characters, or leave it empty")
    .transform((v) => (v === "" ? null : v)),
});

/** Sets the name shown in greetings, task lists and the team page. */
export async function updateMyProfile(db: Db, actor: Actor, input: unknown): Promise<void> {
  const { fullName } = parseInput(profileInput, input);
  await withTenant(db, { orgId: null, userId: actor.userId }, (tx) =>
    tx
      .insert(users)
      .values({ id: actor.userId, email: actor.email, fullName })
      .onConflictDoUpdate({ target: users.id, set: { fullName, updatedAt: new Date() } }),
  );
}

/** A sign-in email someone could move to: a valid address that isn't their current one. */
export function checkNewEmail(current: string, input: unknown): string {
  const email = parseInput(
    z.object({
      email: z
        .string()
        .trim()
        .toLowerCase()
        .pipe(z.email("Enter a valid email address").max(254, "That email is too long")),
    }),
    input,
  ).email;
  if (email === current.toLowerCase())
    throw new AppError("VALIDATION", "That is already your sign-in email.");
  return email;
}

/**
 * After a sign-in email change is confirmed, the app's own record follows it (it is shown to the
 * team and used to match invitations). Does nothing when it already matches.
 */
export async function syncMyEmail(db: Db, actor: Actor): Promise<void> {
  await withTenant(db, { orgId: null, userId: actor.userId }, (tx) =>
    tx
      .update(users)
      .set({ email: actor.email, updatedAt: new Date() })
      .where(and(eq(users.id, actor.userId), sql`${users.email} <> ${actor.email}`)),
  );
}

/** Just my name, for the avatar in the top bar on every page (one small query). */
export async function getMyName(db: Db, actor: Actor): Promise<string | null> {
  return withTenant(db, { orgId: null, userId: actor.userId }, async (tx) => {
    const [me] = await tx
      .select({ fullName: users.fullName })
      .from(users)
      .where(eq(users.id, actor.userId));
    return me?.fullName ?? null;
  });
}

/**
 * Sets or removes my profile photo: a 256 x 256 PNG made by the cropper in the browser.
 * The size and type are checked again here, from the bytes, like business logos.
 */
export async function setMyAvatar(db: Db, actor: Actor, avatarPng: string | null): Promise<void> {
  const value = avatarPng?.trim() || null;
  if (value) {
    const check = checkLogoDataUrl(value);
    if (!check.ok) throw new AppError("VALIDATION", check.reason.replace("logo", "photo"));
  }
  await withTenant(db, { orgId: null, userId: actor.userId }, (tx) =>
    tx
      .insert(users)
      .values({
        id: actor.userId,
        email: actor.email,
        fullName: actor.name ?? null,
        avatarPng: value,
      })
      .onConflictDoUpdate({ target: users.id, set: { avatarPng: value, updatedAt: new Date() } }),
  );
}

/** My profile photo (a PNG data URL), or null. */
export async function getMyAvatar(db: Db, actor: Actor): Promise<string | null> {
  return withTenant(db, { orgId: null, userId: actor.userId }, async (tx) => {
    const [me] = await tx
      .select({ avatarPng: users.avatarPng })
      .from(users)
      .where(eq(users.id, actor.userId));
    return me?.avatarPng ?? null;
  });
}

export const birthdayInput = z.object({
  /** "MM-DD", or empty to remove it. */
  birthday: z.preprocess(
    (v) => (v === "" || v == null ? null : String(v).trim()),
    z
      .string()
      .regex(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "Choose the month and day")
      .refine((v) => {
        const [m, d] = v.split("-").map(Number) as [number, number];
        return d <= [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]!;
      }, "That day doesn't exist in that month")
      .nullable(),
  ),
  showBirthday: z.preprocess((v) => v === true || v === "on", z.boolean()),
});

/**
 * My birthday (day and month only) and whether my teammates may see it on their home page.
 * Removing the date also stops sharing it.
 */
export async function updateMyBirthday(db: Db, actor: Actor, input: unknown): Promise<void> {
  const { birthday, showBirthday } = parseInput(birthdayInput, input);
  const [m, d] = birthday ? (birthday.split("-").map(Number) as [number, number]) : [null, null];
  await withTenant(db, { orgId: null, userId: actor.userId }, (tx) =>
    tx
      .update(users)
      .set({
        birthMonth: m,
        birthDay: d,
        showBirthday: Boolean(birthday) && showBirthday,
        updatedAt: new Date(),
      })
      .where(eq(users.id, actor.userId)),
  );
}
