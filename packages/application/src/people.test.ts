import { createDb, type Db } from "@obd/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { decideLeave, getLeave, leaveAtAGlance, requestLeave } from "./leave";
import { setPermissionGrant } from "./members";
import {
  addOnboardingStep,
  getOnboarding,
  getStaff,
  importSriLankaHolidays,
  listHolidays,
  listStaff,
  setHolidayDayOff,
  setOnboardingStepDone,
  startOnboarding,
  updateStaffPrivate,
  updateStaffWork,
} from "./people";
import { code, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;

describe.skipIf(!url)("people & HR", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  it("keeps private details apart from Team & access", async () => {
    const t = await makeTeam(db, "admin", "member", "viewer");
    // the person fills in their own private details
    expect(
      await code(
        updateStaffPrivate(db, t.member, t.orgId, t.member.userId, {
          personalPhone: "077 123 4567",
          emergencyName: "Nimal Perera",
          hrNotes: "sneaky", // ignored: only HR writes HR notes
        }),
      ),
    ).toBe("OK");
    const own = await getStaff(db, t.member, t.orgId, t.member.userId);
    expect(own.private?.personalPhone).toBe("077 123 4567");
    expect(own.hrNotes).toBeNull();
    expect(own.canEditWork).toBe(false);

    // the Admin manages access but doesn't see private details, nor edit them
    const byAdmin = await getStaff(db, t.admin, t.orgId, t.member.userId);
    expect(byAdmin.private).toBeNull();
    expect(
      await code(updateStaffPrivate(db, t.admin, t.orgId, t.member.userId, { personalPhone: "1" })),
    ).toBe("FORBIDDEN");
    expect(
      await code(updateStaffWork(db, t.admin, t.orgId, t.member.userId, { jobTitle: "x" })),
    ).toBe("FORBIDDEN");
    // a viewer sees the directory, not private details
    expect((await getStaff(db, t.viewer, t.orgId, t.member.userId)).private).toBeNull();

    // the Owner (HR) sees and edits everything
    expect(
      await code(
        updateStaffWork(db, t.owner, t.orgId, t.member.userId, {
          jobTitle: "Designer",
          managerUserId: t.admin.userId,
          employmentType: "full_time",
          startDate: "2025-01-06",
        }),
      ),
    ).toBe("OK");
    expect(
      await code(updateStaffPrivate(db, t.owner, t.orgId, t.member.userId, { hrNotes: "Good" })),
    ).toBe("OK");
    const byOwner = await getStaff(db, t.owner, t.orgId, t.member.userId);
    expect(byOwner.private?.emergencyName).toBe("Nimal Perera"); // a partial save keeps the rest
    expect(byOwner.hrNotes).toBe("Good");
    expect(
      await code(
        updateStaffWork(db, t.owner, t.orgId, t.member.userId, {
          managerUserId: t.member.userId,
        }),
      ),
    ).toBe("VALIDATION");

    const dir = await listStaff(db, t.viewer, t.orgId);
    const row = dir.staff.find((s) => s.person.userId === t.member.userId)!;
    expect(row.jobTitle).toBe("Designer");
    expect(row.manager?.userId).toBe(t.admin.userId);
    expect(JSON.stringify(dir)).not.toContain("077 123 4567");

    // the Owner can hand HR to the Admin as an extra permission
    await setPermissionGrant(db, t.owner, t.orgId, t.admin.userId, "hr.staff.manage", true);
    expect((await getStaff(db, t.admin, t.orgId, t.member.userId)).private).not.toBeNull();
  });

  it("lets a manager decide their team's leave, and skips holidays", async () => {
    const t = await makeTeam(db, "member", "project_manager", "finance_manager");
    await updateStaffWork(db, t.owner, t.orgId, t.member.userId, {
      managerUserId: t.project_manager.userId,
    });
    await importSriLankaHolidays(db, t.owner, t.orgId, { year: 2027, set: "poya_mercantile" });
    const hol = await listHolidays(db, t.member, t.orgId, { year: 2027 });
    expect(hol.holidays.length).toBe(25);
    expect(hol.canManage).toBe(false);
    // public-only days are working days for this business
    expect(hol.holidays.find((h) => h.name === "Good Friday")?.dayOff).toBe(false);
    expect(
      await code(importSriLankaHolidays(db, t.member, t.orgId, { year: 2027, set: "all" })),
    ).toBe("FORBIDDEN");

    // Mon 12 to Fri 16 April 2027 has two New Year holidays
    const { days, id } = await requestLeave(db, t.member, t.orgId, {
      type: "annual",
      startDate: "2027-04-12",
      endDate: "2027-04-16",
    });
    expect(days).toBe(3);

    const leave = await getLeave(db, t.member, t.orgId, { year: 2027 });
    expect(leave.approver?.userId).toBe(t.project_manager.userId);

    // the manager sees and decides; someone else's manager doesn't
    const pm = await getLeave(db, t.project_manager, t.orgId, { year: 2027 });
    expect(pm.canDecide).toBe(true);
    expect(pm.canManage).toBe(false);
    expect(pm.toApprove.map((r) => r.id)).toEqual([id]);
    expect(pm.toApprove[0]!.type).toBe("annual");
    expect((await leaveAtAGlance(db, t.project_manager, t.orgId)).toApprove).toBe(1);
    expect(
      await code(decideLeave(db, t.finance_manager, t.orgId, id, { decision: "approve" })),
    ).toBe("FORBIDDEN");
    expect(
      await code(decideLeave(db, t.project_manager, t.orgId, id, { decision: "approve" })),
    ).toBe("OK");

    // closing on Good Friday changes a later request, not the stored one
    const gf = hol.holidays.find((h) => h.name === "Good Friday")!;
    await setHolidayDayOff(db, t.owner, t.orgId, gf.id, true);
    expect(
      await code(
        requestLeave(db, t.member, t.orgId, {
          type: "casual",
          startDate: "2027-03-26",
          endDate: "2027-03-26",
        }),
      ),
    ).toBe("VALIDATION");
  });

  it("runs onboarding checklists", async () => {
    const t = await makeTeam(db, "member", "admin");
    expect(await code(startOnboarding(db, t.admin, t.orgId, t.member.userId))).toBe("FORBIDDEN");
    const { id } = await startOnboarding(db, t.owner, t.orgId, t.member.userId);
    expect(await code(startOnboarding(db, t.owner, t.orgId, t.member.userId))).toBe("VALIDATION");
    await addOnboardingStep(db, t.owner, t.orgId, id, {
      label: "Collect the uniform",
      owner: "person",
    });

    const mine = await getOnboarding(db, t.member, t.orgId);
    expect(mine.canManage).toBe(false);
    expect(mine.checklists).toHaveLength(1);
    const steps = mine.checklists[0]!.steps;
    expect(steps.at(-1)!.label).toBe("Collect the uniform");
    const forMe = steps.find((s) => s.owner === "person")!;
    const forHr = steps.find((s) => s.owner === "hr")!;
    expect(await code(setOnboardingStepDone(db, t.member, t.orgId, forMe.id, true))).toBe("OK");
    expect(await code(setOnboardingStepDone(db, t.member, t.orgId, forHr.id, true))).toBe(
      "FORBIDDEN",
    );
    // others don't see it
    expect((await getOnboarding(db, t.admin, t.orgId)).checklists).toHaveLength(0);

    const hr = await getOnboarding(db, t.owner, t.orgId);
    expect(hr.checklists[0]!.done).toBe(1);
    expect(hr.without.map((p) => p.userId)).not.toContain(t.member.userId);
  });
});
