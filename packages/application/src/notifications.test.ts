import { createDb, notifications, withTenant, type Db } from "@obd/db";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createContact } from "./contacts";
import { createCustomRole } from "./custom-roles";
import { createInvoice, issueInvoice } from "./invoices";
import { receiveStock, setStockSettings } from "./inventory";
import { createItem } from "./items";
import { decideLeave, requestLeave } from "./leave";
import {
  dailySummaries,
  listMyNotifications,
  markNotificationsRead,
  runDailyChecks,
  setMyDailyEmail,
} from "./notifications";
import { addProjectMember, createProject } from "./projects";
import { addTaskComment, createTask, setTaskStatus } from "./tasks";
import { acceptInvitation, inviteMember } from "./invitations";
import { person, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;
const day = (offset: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

describe.skipIf(!url)("notifications", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  const titles = async (who: Parameters<typeof listMyNotifications>[1], orgId: string) =>
    (await listMyNotifications(db, who, orgId)).items.map((n) => n.title);

  it("tells people about tasks given to them, comments and reviews, never the one who did it", async () => {
    const t = await makeTeam(db, "project_manager", "member");
    const p = await createProject(db, t.owner, t.orgId, { name: "Shop sign" });
    await addProjectMember(db, t.owner, t.orgId, p.id, t.member.userId);
    const task = await createTask(db, t.owner, t.orgId, p.id, {
      title: "Draw the sign",
      assigneeIds: [t.member.userId, t.owner.userId],
    });
    expect(await titles(t.member, t.orgId)).toEqual([
      expect.stringMatching(/gave you a task: Draw the sign$/),
    ]);
    expect(await titles(t.owner, t.orgId)).toEqual([]); // not told about their own action

    await addTaskComment(db, t.member, t.orgId, task.id, "First sketch is ready");
    expect((await titles(t.owner, t.orgId))[0]).toMatch(/commented on Draw the sign/);

    await setTaskStatus(db, t.member, t.orgId, task.id, "in_review");
    expect((await titles(t.owner, t.orgId))[0]).toBe("Ready for your review: Draw the sign");

    const mine = await listMyNotifications(db, t.owner, t.orgId);
    expect(mine.unread).toBe(2);
    await markNotificationsRead(db, t.owner, t.orgId, [mine.items[0]!.id]);
    expect((await listMyNotifications(db, t.owner, t.orgId)).unread).toBe(1);
    await markNotificationsRead(db, t.owner, t.orgId, "all");
    expect((await listMyNotifications(db, t.owner, t.orgId)).unread).toBe(0);
  });

  it("keeps each person's notifications to themselves", async () => {
    const t = await makeTeam(db, "admin");
    const p = await createProject(db, t.owner, t.orgId, { name: "Private" });
    await addProjectMember(db, t.owner, t.orgId, p.id, t.admin.userId);
    await createTask(db, t.owner, t.orgId, p.id, {
      title: "Only for admin",
      assigneeIds: [t.admin.userId],
    });
    // the owner can't see, read or clear the admin's, even straight from the table
    const seen = await withTenant(db, { orgId: t.orgId, userId: t.owner.userId }, (tx) =>
      tx.select().from(notifications),
    );
    expect(seen).toEqual([]);
    const cleared = await withTenant(db, { orgId: t.orgId, userId: t.owner.userId }, (tx) =>
      tx.execute(sql`update notifications set read_at = now() returning id`),
    );
    expect(cleared.rows).toEqual([]);
    expect((await listMyNotifications(db, t.admin, t.orgId)).unread).toBe(1);
  });

  it("sends leave to the approver and the answer back; any role can ask", async () => {
    const t = await makeTeam(db, "admin");
    // a custom role with nothing about the team can still ask for leave
    const role = await createCustomRole(db, t.owner, t.orgId, {
      name: "Cashier",
      permissions: { "sales.sale.record": "ALL" },
    });
    const cashier = person("cashier");
    const { token } = await inviteMember(db, t.owner, t.orgId, {
      email: cashier.email,
      roleKey: `custom:${role}`,
    });
    await acceptInvitation(db, cashier, token);
    // with no manager set, whoever handles leave (the owner here) is told
    let weekday = 10;
    while ([0, 6].includes(new Date(`${day(weekday)}T00:00:00Z`).getUTCDay())) weekday++;
    const r = await requestLeave(db, cashier, t.orgId, {
      type: "unpaid",
      startDate: day(weekday),
      endDate: day(weekday),
    });
    expect((await titles(t.owner, t.orgId))[0]).toMatch(/asked for unpaid leave/);
    await decideLeave(db, t.owner, t.orgId, r.id, { decision: "approve", note: "Fine" });
    expect((await titles(cashier, t.orgId))[0]).toBe("Your unpaid leave was approved");
  });

  it("runs the daily checks once a day: overdue invoices, low stock, things due today", async () => {
    const t = await makeTeam(db, "finance_manager", "member");
    const client = await createContact(db, t.owner, t.orgId, { name: "Late Payer Ltd" });
    const inv = await createInvoice(db, t.owner, t.orgId, {
      contactId: client.id,
      dueDate: day(-3),
      lines: [{ description: "Work", quantity: "1", unitPrice: "1000" }],
    });
    await issueInvoice(db, t.owner, t.orgId, inv.id, { issueDate: day(-20) });
    const { id: box } = await createItem(db, t.owner, t.orgId, {
      kind: "product",
      name: "Gift box",
      unitPrice: "500",
    });
    await receiveStock(db, t.owner, t.orgId, { itemId: box, quantity: "2" }, day(0));
    await setStockSettings(db, t.owner, t.orgId, {
      itemId: box,
      trackStock: "on",
      lowStockAt: "3",
    });
    const p = await createProject(db, t.owner, t.orgId, { name: "Today" });
    await addProjectMember(db, t.owner, t.orgId, p.id, t.member.userId);
    await createTask(db, t.owner, t.orgId, p.id, {
      title: "Due now",
      dueDate: day(0),
      assigneeIds: [t.member.userId],
    });

    expect(await runDailyChecks(db, t.orgId, day(0))).toBe(true);
    expect(await runDailyChecks(db, t.orgId, day(0))).toBe(false); // once a day
    const fin = await titles(t.finance_manager, t.orgId);
    expect(fin).toEqual(expect.arrayContaining([expect.stringMatching(/is overdue$/)]));
    expect(fin).toContain("Gift box is running low"); // finance managers look after stock too
    const own = await titles(t.owner, t.orgId);
    expect(own).toEqual(
      expect.arrayContaining(["Gift box is running low", expect.stringMatching(/is overdue$/)]),
    );
    const member = await titles(t.member, t.orgId);
    expect(member).toEqual(expect.arrayContaining(["Due today: Due now"]));
    expect(member.some((x) => /overdue|Gift box/.test(x))).toBe(false); // not theirs to handle
    // the next day says nothing new about the same overdue invoice
    await runDailyChecks(db, t.orgId, day(1));
    const again = await titles(t.owner, t.orgId);
    expect(again.filter((x) => /is overdue$/.test(x))).toHaveLength(1);

    // the morning email: only people with something new, and only if they want it
    const summaries = await dailySummaries(db, t.orgId);
    expect(summaries.map((s) => s.userId).sort()).toEqual(
      [t.owner.userId, t.finance_manager.userId, t.member.userId].sort(),
    );
    await setMyDailyEmail(db, t.member, false);
    expect((await dailySummaries(db, t.orgId)).map((s) => s.userId)).not.toContain(t.member.userId);
  });
});
