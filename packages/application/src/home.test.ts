import { createDb, type Db } from "@obd/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createContact } from "./contacts";
import { addDays, getHomeSummary } from "./home";
import { addProjectMember, createProject, setProjectArchived } from "./projects";
import { createTask, setTaskStatus } from "./tasks";
import { code, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;
const TODAY = "2026-11-20";

describe("addDays", () => {
  it("adds calendar days across month and year ends", () => {
    expect(addDays("2026-11-20", 7)).toBe("2026-11-27");
    expect(addDays("2026-11-28", 5)).toBe("2026-12-03");
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
  });
});

describe.skipIf(!url)("home summary", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  async function setup() {
    const t = await makeTeam(db, "member", "finance_manager", "viewer");
    const client = await createContact(db, t.owner, t.orgId, { name: "Acme" });
    const a = await createProject(db, t.owner, t.orgId, {
      name: "Shop A",
      clientId: client.id,
      dueDate: addDays(TODAY, 3),
    });
    const b = await createProject(db, t.owner, t.orgId, {
      name: "Late B",
      dueDate: addDays(TODAY, -2),
    });
    await createProject(db, t.owner, t.orgId, { name: "Far C", dueDate: addDays(TODAY, 60) });
    await addProjectMember(db, t.owner, t.orgId, a.id, t.member.userId);
    await addProjectMember(db, t.owner, t.orgId, a.id, t.viewer.userId);

    const task = (projectId: string, title: string, days: number | null, assigneeId?: string) =>
      createTask(db, t.owner, t.orgId, projectId, {
        title,
        dueDate: days === null ? null : addDays(TODAY, days),
        assigneeIds: assigneeId ? [assigneeId] : [],
      });
    await task(a.id, "Member late", -1, t.member.userId);
    await task(a.id, "Member soon", 2, t.member.userId);
    await task(a.id, "Member later", 30, t.member.userId);
    const done = await task(a.id, "Member done late", -5, t.member.userId);
    await setTaskStatus(db, t.owner, t.orgId, done.id, "done");
    await task(a.id, "Nobody's", null);
    await task(b.id, "Owner late", -3, t.owner.userId);
    return { ...t, a, b };
  }

  it("gives the Owner the whole business", async () => {
    const t = await setup();
    const s = await getHomeSummary(db, t.owner, t.orgId, TODAY);
    expect(s.myTasks).toMatchObject({ open: 1, overdue: 1 });
    expect(s.projects?.active).toBe(3);
    expect(s.projects?.dueSoon.map((p) => [p.name, p.overdue])).toEqual([
      ["Late B", true],
      ["Shop A", false],
    ]);
    expect(s.overdueTasks?.count).toBe(2);
    expect(s.overdueTasks?.items.map((x) => x.title)).toEqual(["Owner late", "Member late"]);
    expect(s.unassignedTasks).toBe(1);
    expect(s.clients).toBe(1);
    expect(s.team).toEqual({ members: 4, seatsUsed: 4, seatLimit: 10 });
  });

  it("gives a Member only their own work and projects", async () => {
    const t = await setup();
    const s = await getHomeSummary(db, t.member, t.orgId, TODAY);
    expect(s.myTasks?.open).toBe(4 - 1); // late, soon, later (done excluded)
    expect(s.myTasks?.overdue).toBe(1);
    expect(s.myTasks?.upcoming.map((x) => x.title)).toEqual(["Member late", "Member soon"]);
    expect(s.projects).toMatchObject({ active: 1 });
    expect(s.projects?.dueSoon.map((p) => p.name)).toEqual(["Shop A"]);
    expect(s.overdueTasks?.items.map((x) => x.title)).toEqual(["Member late"]);
    expect([s.unassignedTasks, s.clients, s.team]).toEqual([null, null, null]);
  });

  it("follows each role's limits", async () => {
    const t = await setup();
    // Finance Manager: sees every project, but tasks only on their own projects (none)
    const fm = await getHomeSummary(db, t.finance_manager, t.orgId, TODAY);
    expect(fm.projects?.active).toBe(3);
    expect(fm.overdueTasks).toEqual({ count: 0, items: [] });
    expect(fm.clients).toBe(1);
    expect(fm.team).toBeNull();
    // Viewer: sees the one project and its tasks, nothing to manage
    const v = await getHomeSummary(db, t.viewer, t.orgId, TODAY);
    expect(v.projects?.active).toBe(1);
    expect(v.overdueTasks?.count).toBe(1);
    expect([v.clients, v.team, v.unassignedTasks]).toEqual([null, null, null]);
  });

  it("leaves archived projects out", async () => {
    const t = await setup();
    await setProjectArchived(db, t.owner, t.orgId, t.b.id, true);
    const s = await getHomeSummary(db, t.owner, t.orgId, TODAY);
    expect(s.projects?.dueSoon.map((p) => p.name)).toEqual(["Shop A"]);
    expect(s.overdueTasks?.items.map((x) => x.title)).toEqual(["Member late"]);
    expect(s.myTasks?.open).toBe(0);
  });

  it("refuses people outside the business", async () => {
    const t = await makeTeam(db);
    const other = await makeTeam(db);
    expect(await code(getHomeSummary(db, other.owner, t.orgId, TODAY))).toBe("FORBIDDEN");
    expect(await code(getHomeSummary(db, t.owner, t.orgId, "20-11-2026"))).toBe("VALIDATION");
  });

  it("counts what I finished today, and how far each project has got", async () => {
    const t = await makeTeam(db);
    // completion times are real, so "today" here is the real date in the business's timezone
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" });
    const p = await createProject(db, t.owner, t.orgId, {
      name: "Shop",
      dueDate: addDays(today, 5),
    });
    const task = (title: string, days: number) =>
      createTask(db, t.owner, t.orgId, p.id, {
        title,
        dueDate: addDays(today, days),
        assigneeIds: [t.owner.userId],
      });
    const late = await task("Late", -1);
    await task("Due today", 0);
    await task("Next week", 7);
    await setTaskStatus(db, t.owner, t.orgId, late.id, "done");

    const s = await getHomeSummary(db, t.owner, t.orgId, today);
    // done today: 1; still due now: "Due today" (the late one is done)
    expect(s.myTasks).toMatchObject({ open: 2, overdue: 0, dueNow: 1, doneToday: 1 });
    expect(s.projects?.dueSoon.map((x) => [x.name, x.tasksDone, x.tasksTotal])).toEqual([
      ["Shop", 1, 3],
    ]);
    // a completion on another day doesn't count for today
    expect((await getHomeSummary(db, t.owner, t.orgId, addDays(today, 1))).myTasks?.doneToday).toBe(
      0,
    );
  });
});
