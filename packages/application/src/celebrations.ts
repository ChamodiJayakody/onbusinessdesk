import { memberships, organizations, users, withTenant, type Db } from "@obd/db";
import { dateIn, displayName, upcomingCelebrations, type Celebration } from "@obd/domain";
import { and, eq } from "drizzle-orm";
import type { Actor } from "./organizations";

/**
 * Birthdays and work anniversaries in this business, from yesterday to a week ahead.
 * A birthday shows only for people who chose to share it (their own shows to them either way);
 * anniversaries count from the day someone joined this business.
 */
export async function teamCelebrations(
  db: Db,
  actor: Actor,
  orgId: string,
): Promise<{ celebrations: Celebration[]; orgName: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const [org] = await tx
      .select({ name: organizations.name, tz: organizations.timezone })
      .from(organizations)
      .where(eq(organizations.id, orgId));
    const tz = org?.tz ?? "Asia/Colombo";
    const rows = await tx
      .select({
        userId: users.id,
        fullName: users.fullName,
        email: users.email,
        birthMonth: users.birthMonth,
        birthDay: users.birthDay,
        showBirthday: users.showBirthday,
        joinedAt: memberships.createdAt,
      })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.orgId, orgId), eq(memberships.status, "active")));
    const people = rows.map((r) => {
      const shared = r.showBirthday || r.userId === actor.userId;
      return {
        userId: r.userId,
        name: displayName(r.fullName, r.email),
        birthMonth: shared ? r.birthMonth : null,
        birthDay: shared ? r.birthDay : null,
        joinedOn: dateIn(r.joinedAt, tz),
      };
    });
    return {
      celebrations: upcomingCelebrations(dateIn(new Date(), tz), people),
      orgName: org?.name ?? "",
    };
  });
}
