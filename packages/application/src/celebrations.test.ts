import { createDb, memberships, type Db } from "@obd/db";
import { addDays, dateIn } from "@obd/domain";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { teamCelebrations } from "./celebrations";
import { getMyProfile, updateMyBirthday } from "./profile";
import { code, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;
const admin = process.env.DATABASE_URL_ADMIN;

describe.skipIf(!url)("team celebrations", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  it("shows shared birthdays only, and anniversaries from the joining day", async () => {
    const t = await makeTeam(db, "member");
    const today = dateIn(new Date(), "Asia/Colombo");
    const md = (iso: string) => iso.slice(5);
    await updateMyBirthday(db, t.member, { birthday: md(addDays(today, 2)), showBirthday: "on" });
    await updateMyBirthday(db, t.owner, { birthday: md(today), showBirthday: "" });
    expect((await getMyProfile(db, t.owner)).birthday).toBe(md(today));

    // the member sees their own birthday, not the owner's hidden one
    const forMember = await teamCelebrations(db, t.member, t.orgId);
    expect(forMember.celebrations.map((c) => [c.userId, c.kind, c.daysAway])).toEqual([
      [t.member.userId, "birthday", 2],
    ]);
    // the owner sees their own (today) and the member's
    const forOwner = await teamCelebrations(db, t.owner, t.orgId);
    expect(forOwner.celebrations.map((c) => c.daysAway)).toEqual([0, 2]);

    expect(await code(updateMyBirthday(db, t.owner, { birthday: "02-30" }))).toBe("VALIDATION");
    await updateMyBirthday(db, t.owner, { birthday: "", showBirthday: "on" });
    expect(await getMyProfile(db, t.owner)).toMatchObject({ birthday: null, showBirthday: false });

    // a member who joined a year ago tomorrow
    if (admin) {
      const { db: adb, close: aclose } = createDb(admin, { max: 1 });
      await adb
        .update(memberships)
        .set({
          createdAt: sql`(${addDays(today, 1)}::date - interval '1 year') + interval '6 hours'`,
        })
        .where(and(eq(memberships.orgId, t.orgId), eq(memberships.userId, t.member.userId)));
      await aclose();
      const later = await teamCelebrations(db, t.owner, t.orgId);
      expect(later.celebrations.find((c) => c.kind === "anniversary")).toMatchObject({
        userId: t.member.userId,
        years: 1,
        daysAway: 1,
      });
    }
  });
});
