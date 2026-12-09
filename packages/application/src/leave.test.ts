import { createDb, type Db } from "@obd/db";
import { addDays, dateIn } from "@obd/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getCalendar } from "./calendar";
import {
  cancelLeave,
  decideLeave,
  getLeave,
  leaveAtAGlance,
  requestLeave,
  updateLeaveSettings,
} from "./leave";
import { code, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;

/** The next Monday at least a week away, so the tests never depend on today's weekday. */
function nextMonday(from: string) {
  let d = addDays(from, 7);
  while (new Date(`${d}T00:00:00Z`).getUTCDay() !== 1) d = addDays(d, 1);
  return d;
}

describe.skipIf(!url)("leave", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  it("asks, approves, counts working days and keeps the details private", async () => {
    const t = await makeTeam(db, "member", "viewer");
    const today = dateIn(new Date(), "Asia/Colombo");
    const mon = nextMonday(today);
    if (mon.slice(0, 4) !== addDays(mon, 13).slice(0, 4)) return; // skip across New Year

    // Monday to Sunday = 5 working days
    const a = await requestLeave(db, t.member, t.orgId, {
      type: "annual",
      startDate: mon,
      endDate: addDays(mon, 6),
      reason: "Family trip",
    });
    expect(a.days).toBe(5);
    // overlapping days are refused
    expect(
      await code(
        requestLeave(db, t.member, t.orgId, { type: "casual", startDate: addDays(mon, 2) }),
      ),
    ).toBe("VALIDATION");
    // a half day
    const half = await requestLeave(db, t.member, t.orgId, {
      type: "casual",
      startDate: addDays(mon, 8),
      halfDay: "am",
    });
    expect(half.days).toBe(0.5);
    // more than the allowance (14 annual, 5 asked already)
    expect(
      await code(
        requestLeave(db, t.member, t.orgId, {
          type: "annual",
          startDate: addDays(mon, 14),
          endDate: addDays(mon, 27),
        }),
      ),
    ).toBe("VALIDATION");

    // members can't decide; the owner can
    expect(await code(decideLeave(db, t.member, t.orgId, a.id, { decision: "approve" }))).toBe(
      "FORBIDDEN",
    );
    const forOwner = await getLeave(db, t.owner, t.orgId);
    expect(forOwner.canManage).toBe(true);
    expect(forOwner.toApprove.map((r) => r.id).sort()).toEqual([a.id, half.id].sort());
    await decideLeave(db, t.owner, t.orgId, a.id, { decision: "approve" });
    await decideLeave(db, t.owner, t.orgId, half.id, { decision: "decline", note: "Busy week" });
    expect(await code(decideLeave(db, t.owner, t.orgId, a.id, { decision: "decline" }))).toBe(
      "VALIDATION",
    );

    const mine = await getLeave(db, t.member, t.orgId, { year: Number(mon.slice(0, 4)) });
    expect(mine.balances.find((b) => b.type === "annual")).toMatchObject({
      allowance: 14,
      used: 5,
      left: 9,
    });
    expect(mine.mine.find((r) => r.id === half.id)?.status).toBe("declined");
    expect(mine.toApprove).toEqual([]);

    // the viewer sees that the member is off, but not the kind or the reason
    const forViewer = await getLeave(db, t.viewer, t.orgId);
    const seen = forViewer.upcoming.find((r) => r.id === a.id)!;
    expect(seen).toMatchObject({ type: null, reason: null, canCancel: false });

    // it shows on the calendar for everyone
    const cal = await getCalendar(db, t.viewer, t.orgId, { from: mon, to: addDays(mon, 6) });
    expect(cal.items.filter((i) => i.kind === "leave")[0]?.days).toHaveLength(7);

    // approved leave that hasn't started can still be cancelled by its owner
    await cancelLeave(db, t.member, t.orgId, a.id);
    expect((await getLeave(db, t.member, t.orgId)).upcoming.some((r) => r.id === a.id)).toBe(false);
  });

  it("follows the business's working week and shows who is off today", async () => {
    const t = await makeTeam(db, "admin", "member");
    expect(
      await code(
        updateLeaveSettings(db, t.member, t.orgId, {
          annual: 20,
          casual: 7,
          sick: 7,
          workWeek: "mon_sat",
        }),
      ),
    ).toBe("FORBIDDEN");
    await updateLeaveSettings(db, t.admin, t.orgId, {
      annual: 20,
      casual: 7,
      sick: 7,
      workWeek: "mon_sat_half",
    });
    const today = dateIn(new Date(), "Asia/Colombo");
    const mon = nextMonday(today);
    const r = await requestLeave(db, t.member, t.orgId, {
      type: "unpaid",
      startDate: mon,
      endDate: addDays(mon, 6),
    });
    expect(r.days).toBe(5.5);
    expect((await getLeave(db, t.member, t.orgId)).allowances.annual).toBe(20);

    // leave covering today
    const now = await requestLeave(db, t.member, t.orgId, {
      type: "sick",
      startDate: today,
      endDate: addDays(today, 1),
    }).catch(() => null); // today may be a Sunday (no working days)
    if (now) {
      await decideLeave(db, t.admin, t.orgId, now.id, { decision: "approve" });
      const glance = await leaveAtAGlance(db, t.admin, t.orgId);
      expect(glance.offToday.map((p) => p.userId)).toContain(t.member.userId);
      expect(glance.toApprove).toBe(1);
      expect((await leaveAtAGlance(db, t.member, t.orgId)).toApprove).toBeNull();
    }
  });
});
