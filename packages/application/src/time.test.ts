import { createDb, timeEntries, withTenant, type Db } from "@obd/db";
import { dateIn } from "@obd/domain";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createContact } from "./contacts";
import { deleteInvoice, getInvoice, issueInvoice, voidInvoice } from "./invoices";
import { addProjectMember, createProject } from "./projects";
import { updateTimeBilling } from "./settings";
import { createTask, getTask } from "./tasks";
import { code, makeTeam } from "./test-helpers";
import {
  billProjectTime,
  deleteTimeEntry,
  getProjectTime,
  getTaskTime,
  getTimesheet,
  logTime,
  myWeekMinutes,
  setProjectBillingMethod,
  setProjectRates,
  startTimer,
  stopTimer,
  updateTimeEntry,
} from "./time";
import { loadWorkspace } from "./workspace";

const url = process.env.DATABASE_URL_APP;
const today = () => dateIn(new Date(), "Asia/Colombo");

describe.skipIf(!url)("time tracking", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  async function setup(billing: "hourly" | "fixed" = "hourly") {
    const t = await makeTeam(db, "member", "viewer", "project_manager", "finance_manager");
    await updateTimeBilling(db, t.owner, t.orgId, { timeBilling: billing });
    const client = await createContact(db, t.owner, t.orgId, { name: "Acme Ltd" });
    const project = await createProject(db, t.owner, t.orgId, {
      name: "Website",
      clientId: client.id,
    });
    for (const p of [t.member, t.viewer, t.project_manager])
      await addProjectMember(db, t.owner, t.orgId, project.id, p.userId);
    const task = await createTask(db, t.owner, t.orgId, project.id, {
      title: "Home page",
      estimate: "3h",
      assigneeIds: [t.member.userId],
    });
    const other = await createTask(db, t.owner, t.orgId, project.id, { title: "Contact form" });
    return { ...t, client, project, task, other };
  }

  it("runs one timer at a time and shows it on every page", async () => {
    const t = await setup();
    await startTimer(db, t.member, t.orgId, t.task.id);
    let w = await loadWorkspace(db, t.member, t.orgId);
    expect(w.runningTimer).toMatchObject({ taskId: t.task.id, taskTitle: "Home page" });

    // pretend it has run for 90 minutes, then start another: the first one stops
    await withTenant(db, { orgId: t.orgId, userId: t.member.userId }, (tx) =>
      tx
        .update(timeEntries)
        .set({ startedAt: new Date(Date.now() - 90 * 60000) })
        .where(eq(timeEntries.userId, t.member.userId)),
    );
    // the member may start a timer on a task they are not on? No: Members change only their own tasks
    expect(await code(startTimer(db, t.member, t.orgId, t.other.id))).toBe("FORBIDDEN");
    expect(await stopTimer(db, t.member, t.orgId)).toEqual({ minutes: 90 });
    expect(await stopTimer(db, t.member, t.orgId)).toBeNull();
    w = await loadWorkspace(db, t.member, t.orgId);
    expect(w.runningTimer).toBeNull();

    // the owner can start one, and starting a second stops the first
    await startTimer(db, t.owner, t.orgId, t.task.id);
    await startTimer(db, t.owner, t.orgId, t.other.id);
    w = await loadWorkspace(db, t.owner, t.orgId);
    expect(w.runningTimer?.taskId).toBe(t.other.id);
    await stopTimer(db, t.owner, t.orgId);

    const time = await getTaskTime(db, t.member, t.orgId, t.task.id);
    expect(time.totalMinutes).toBe(91); // 90 by the member + 1 by the owner
    expect(time.entries).toHaveLength(1); // a member sees only their own entries
    expect(time.estimateMinutes).toBe(180);
    expect((await getTask(db, t.owner, t.orgId, t.task.id)).spentMinutes).toBe(91);
    // viewers can see the task but can't log time
    expect((await getTaskTime(db, t.viewer, t.orgId, t.task.id)).canLog).toBe(false);
    expect(await code(startTimer(db, t.viewer, t.orgId, t.task.id))).toBe("FORBIDDEN");
  });

  it("logs, changes and deletes typed-in time, with checks", async () => {
    const t = await setup();
    const { id } = await logTime(db, t.member, t.orgId, {
      taskId: t.task.id,
      date: today(),
      duration: "1h 30m",
      note: "Hero section",
      billable: "on",
    });
    expect(
      await code(
        logTime(db, t.member, t.orgId, { taskId: t.task.id, date: "2999-01-01", duration: "1h" }),
      ),
    ).toBe("VALIDATION");
    expect(
      await code(
        logTime(db, t.member, t.orgId, { taskId: t.task.id, date: today(), duration: "25h" }),
      ),
    ).toBe("VALIDATION");
    expect(
      await code(
        logTime(db, t.member, t.orgId, { taskId: t.task.id, date: today(), duration: "x" }),
      ),
    ).toBe("VALIDATION");

    await updateTimeEntry(db, t.member, t.orgId, id, {
      date: today(),
      duration: "2h",
      note: "Hero and footer",
      billable: "",
    });
    let time = await getTaskTime(db, t.member, t.orgId, t.task.id);
    expect(time.entries[0]).toMatchObject({ minutes: 120, billable: false, canEdit: true });
    // only the person who logged it may change it
    expect(
      await code(updateTimeEntry(db, t.owner, t.orgId, id, { date: today(), duration: "1h" })),
    ).toBe("NOT_FOUND");
    await deleteTimeEntry(db, t.member, t.orgId, id);
    time = await getTaskTime(db, t.member, t.orgId, t.task.id);
    expect(time.totalMinutes).toBe(0);
    expect(await myWeekMinutes(db, t.member, t.orgId)).toBe(0);
  });

  it("shows a week of time: my own, or the team's for managers", async () => {
    const t = await setup();
    await logTime(db, t.member, t.orgId, {
      taskId: t.task.id,
      date: today(),
      duration: "2h",
      billable: "on",
    });
    await logTime(db, t.project_manager, t.orgId, {
      taskId: t.other.id,
      date: today(),
      duration: "45m",
      billable: "on",
    });
    const mine = await getTimesheet(db, t.member, t.orgId, { userId: "all" });
    expect(mine.canSeeOthers).toBe(false);
    expect(mine.total).toBe(120); // "all" is ignored: members see only their own
    expect(mine.myTasks.map((x) => x.label)).toEqual(["Website · T-1 Home page"]);

    const team = await getTimesheet(db, t.project_manager, t.orgId, { userId: "all" });
    expect(team.canSeeOthers).toBe(true);
    expect(team.total).toBe(165);
    expect(team.byPerson.map((p) => p.minutes)).toEqual([120, 45]);
    expect(team.days).toHaveLength(7);
    expect(team.dayTotals.reduce((a, b) => a + b, 0)).toBe(165);
    const one = await getTimesheet(db, t.project_manager, t.orgId, { userId: t.member.userId });
    expect(one.total).toBe(120);
    expect(await myWeekMinutes(db, t.member, t.orgId)).toBe(120);
  });

  it("bills unbilled time once, at the right rates, and frees it when voided", async () => {
    const t = await setup();
    await logTime(db, t.member, t.orgId, {
      taskId: t.task.id,
      date: today(),
      duration: "1h 30m",
      billable: "on",
    });
    await logTime(db, t.owner, t.orgId, {
      taskId: t.task.id,
      date: today(),
      duration: "1h",
      billable: "on",
    });
    await logTime(db, t.owner, t.orgId, {
      taskId: t.other.id,
      date: today(),
      duration: "30m",
      billable: "",
    });

    // no rate yet: can't bill
    expect(
      await code(billProjectTime(db, t.owner, t.orgId, t.project.id, { dueDate: "2027-01-31" })),
    ).toBe("VALIDATION");
    // members can't see money or set rates; project managers can't set rates either
    expect(await code(setProjectRates(db, t.member, t.orgId, t.project.id, { rate: "1000" }))).toBe(
      "FORBIDDEN",
    );
    expect((await getProjectTime(db, t.member, t.orgId, t.project.id)).unbilledValue).toBeNull();

    await setProjectRates(db, t.owner, t.orgId, t.project.id, {
      rate: "4,000",
      people: { [t.member.userId]: "3000" },
    });
    const before = await getProjectTime(db, t.owner, t.orgId, t.project.id);
    expect(before).toMatchObject({
      totalMinutes: 180,
      billableMinutes: 150,
      unbilledMinutes: 150,
      rate: "4000.00",
      unbilledValue: "8500.00", // 1.5h × 3,000 + 1h × 4,000
      canBill: true,
    });
    expect(before.byTask.map((x) => [x.label, x.minutes, x.estimateMinutes])).toEqual([
      ["T-1 Home page", 150, 180],
      ["T-2 Contact form", 30, null],
    ]);

    const { invoiceId, minutes } = await billProjectTime(
      db,
      t.finance_manager,
      t.orgId,
      t.project.id,
      {
        dueDate: "2027-01-31",
        taxRate: "",
      },
    );
    expect(minutes).toBe(150);
    const inv = await getInvoice(db, t.owner, t.orgId, invoiceId, today());
    expect(inv.status).toBe("draft");
    expect(inv.contactName).toBe("Acme Ltd");
    expect(inv.total).toBe("8500.00");
    expect(inv.lines.map((l) => l.quantity)).toEqual(["1.5", "1"]);
    // one task at two rates: the line names the people
    expect(inv.lines[0]!.description).toContain("T-1 Home page (");

    // billed time is locked, and can't be billed twice
    const memberEntry = (await getTaskTime(db, t.member, t.orgId, t.task.id)).entries[0]!;
    expect(memberEntry).toMatchObject({ billed: true, canEdit: false });
    expect(await code(deleteTimeEntry(db, t.member, t.orgId, memberEntry.id))).toBe("CONFLICT");
    expect(
      await code(billProjectTime(db, t.owner, t.orgId, t.project.id, { dueDate: "2027-01-31" })),
    ).toBe("CONFLICT");
    // the database refuses changes to billed time too
    await expect(
      withTenant(db, { orgId: t.orgId, userId: t.member.userId }, (tx) =>
        tx.update(timeEntries).set({ minutes: 1 }).where(eq(timeEntries.id, memberEntry.id)),
      ),
    ).rejects.toThrow();

    // deleting the draft frees the time
    await deleteInvoice(db, t.owner, t.orgId, invoiceId);
    expect((await getProjectTime(db, t.owner, t.orgId, t.project.id)).unbilledMinutes).toBe(150);

    // issue and void: freed again
    const again = await billProjectTime(db, t.owner, t.orgId, t.project.id, {
      dueDate: "2027-01-31",
    });
    await issueInvoice(db, t.owner, t.orgId, again.invoiceId, { issueDate: today() });
    expect((await getProjectTime(db, t.owner, t.orgId, t.project.id)).unbilledMinutes).toBe(0);
    await voidInvoice(db, t.owner, t.orgId, again.invoiceId, { reason: "Wrong client" });
    expect((await getProjectTime(db, t.owner, t.orgId, t.project.id)).unbilledMinutes).toBe(150);
  });

  it("keeps time off invoices for businesses that charge a fixed price", async () => {
    const t = await setup("fixed");
    await logTime(db, t.member, t.orgId, {
      taskId: t.task.id,
      date: today(),
      duration: "1h",
      billable: "on", // ignored: not charged by the hour
    });
    let time = await getTaskTime(db, t.member, t.orgId, t.task.id);
    expect(time.hourly).toBe(false);
    expect(time.entries[0]!.billable).toBe(false);
    let project = await getProjectTime(db, t.owner, t.orgId, t.project.id);
    expect(project).toMatchObject({
      hourly: false,
      billingMethod: null,
      businessBilling: "fixed",
      canBill: false,
      canSetRates: false,
      canChangeBilling: true,
    });
    expect(
      await code(billProjectTime(db, t.owner, t.orgId, t.project.id, { dueDate: "2027-01-31" })),
    ).toBe("CONFLICT");
    expect((await getTimesheet(db, t.member, t.orgId, {})).showBillable).toBe(false);

    // one project charged by the hour
    expect(await code(setProjectBillingMethod(db, t.member, t.orgId, t.project.id, "hourly"))).toBe(
      "FORBIDDEN",
    );
    await setProjectBillingMethod(db, t.owner, t.orgId, t.project.id, "hourly");
    project = await getProjectTime(db, t.owner, t.orgId, t.project.id);
    expect(project).toMatchObject({ hourly: true, billingMethod: "hourly", canSetRates: true });
    await startTimer(db, t.member, t.orgId, t.task.id);
    await stopTimer(db, t.member, t.orgId);
    time = await getTaskTime(db, t.member, t.orgId, t.task.id);
    expect(time.entries.map((e) => e.billable).sort()).toEqual([false, true]);
    expect(await code(setProjectBillingMethod(db, t.owner, t.orgId, t.project.id, "weekly"))).toBe(
      "VALIDATION",
    );
  });
});
