import { createDb, type Db } from "@obd/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createContact, deleteContact } from "./contacts";
import {
  createInvoice,
  deleteInvoice,
  getInvoice,
  issueInvoice,
  listInvoices,
  updateInvoice,
  voidInvoice,
} from "./invoices";
import type { Actor } from "./organizations";
import { createProject } from "./projects";
import { code, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;
const TODAY = "2026-11-18";

describe.skipIf(!url)("invoices", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 6 }));
  });
  afterAll(async () => {
    await close();
  });

  const line = (description: string, quantity: string, unitPrice: string, taxRate = "") => ({
    description,
    quantity,
    unitPrice,
    taxRate,
  });

  async function setup<R extends string>(...roles: R[]) {
    const t = await makeTeam(db, ...roles);
    const client = await createContact(db, t.owner, t.orgId, {
      name: "Acme Ltd",
      email: "pay@acme.test",
    });
    const draft = (who: Actor = t.owner, extra: object = {}) =>
      createInvoice(db, who, t.orgId, {
        contactId: client.id,
        dueDate: "2026-12-18",
        lines: [line("Design work", "10", "2,500.00")],
        ...extra,
      });
    const issue = (id: string, who: Actor = t.owner, issueDate = TODAY) =>
      issueInvoice(db, who, t.orgId, id, { issueDate });
    return { ...t, client, draft, issue };
  }

  it("writes a draft with exact totals, edits it and deletes it", async () => {
    const t = await setup();
    const { id } = await createInvoice(db, t.owner, t.orgId, {
      contactId: t.client.id,
      dueDate: "2026-12-18",
      notes: "Thank you!",
      lines: [line("Website design", "1", "150,000"), line("Hosting (months)", "3", "33.33", "18")],
    });
    const inv = await getInvoice(db, t.owner, t.orgId, id, TODAY);
    expect(inv).toMatchObject({
      status: "draft",
      number: null,
      contactName: "Acme Ltd",
      contactEmail: "pay@acme.test",
      subtotal: "150099.99",
      tax: "18.00", // 18 % of 99.99 = 17.9982 → 18.00
      total: "150117.99",
      balance: "0.00", // a draft isn't owed yet
      canEdit: true,
      canIssue: true,
      canVoid: false,
    });
    expect(inv.lines.map((l) => [l.quantity, l.unitPrice, l.taxRate, l.subtotal, l.tax])).toEqual([
      ["1", "150000.00", "0", "150000.00", "0.00"],
      ["3", "33.33", "18", "99.99", "18.00"],
    ]);

    await updateInvoice(db, t.owner, t.orgId, id, {
      contactId: t.client.id,
      dueDate: "2026-12-31",
      lines: [line("Website design", "1.5", "100,000", "2.5")],
    });
    const edited = await getInvoice(db, t.owner, t.orgId, id, TODAY);
    expect([edited.total, edited.dueDate, edited.lines.length, edited.notes]).toEqual([
      "153750.00",
      "2026-12-31",
      1,
      null,
    ]);

    await deleteInvoice(db, t.owner, t.orgId, id);
    expect(await code(getInvoice(db, t.owner, t.orgId, id, TODAY))).toBe("NOT_FOUND");
  });

  it("numbers issued invoices INV-0001, INV-0002… per business, with no gaps", async () => {
    const t = await setup();
    const other = await setup();
    const a = await t.draft();
    const deleted = await t.draft();
    const b = await t.draft();
    await deleteInvoice(db, t.owner, t.orgId, deleted.id); // drafts have no number: nothing is lost

    expect(await t.issue(a.id)).toEqual({ number: "INV-0001" });
    expect(await t.issue(b.id)).toEqual({ number: "INV-0002" });
    expect((await other.issue((await other.draft()).id)).number).toBe("INV-0001"); // separate sequence

    // an issue that fails doesn't use up a number
    const bad = await t.draft();
    expect(await code(t.issue(bad.id, t.owner, "2027-01-01"))).toBe("VALIDATION"); // due before issue
    expect((await t.issue(bad.id)).number).toBe("INV-0003");

    // issued means locked
    expect(await code(t.issue(a.id))).toBe("CONFLICT");
    expect(
      await code(
        updateInvoice(db, t.owner, t.orgId, a.id, {
          contactId: t.client.id,
          dueDate: "2026-12-18",
          lines: [line("Cheaper", "1", "1")],
        }),
      ),
    ).toBe("CONFLICT");
    expect(await code(deleteInvoice(db, t.owner, t.orgId, a.id))).toBe("CONFLICT");
    expect(await getInvoice(db, t.owner, t.orgId, a.id, TODAY)).toMatchObject({
      status: "issued",
      issueDate: TODAY,
      total: "25000.00",
      balance: "25000.00",
      canEdit: false,
      canIssue: false,
      canVoid: true,
    });
  });

  it("never hands out the same number twice, even when issuing at the same moment", async () => {
    const t = await setup();
    const drafts = await Promise.all([1, 2, 3, 4, 5].map(() => t.draft()));
    const issued = await Promise.all(drafts.map((d) => t.issue(d.id)));
    expect(issued.map((i) => i.number).sort()).toEqual([
      "INV-0001",
      "INV-0002",
      "INV-0003",
      "INV-0004",
      "INV-0005",
    ]);
    // and the same draft issued twice at once gets only one number
    const d = await t.draft();
    const twice = await Promise.all([code(t.issue(d.id)), code(t.issue(d.id))]);
    expect(twice.sort()).toEqual(["CONFLICT", "OK"]);
    expect((await t.issue((await t.draft()).id)).number).toBe("INV-0007");
  });

  it("voids an issued invoice for a reason; the number stays used", async () => {
    const t = await setup();
    const d = await t.draft();
    expect(await code(voidInvoice(db, t.owner, t.orgId, d.id, { reason: "Mistake" }))).toBe(
      "CONFLICT",
    ); // drafts are deleted, not voided
    await t.issue(d.id);
    expect(await code(voidInvoice(db, t.owner, t.orgId, d.id, { reason: "" }))).toBe("VALIDATION");
    await voidInvoice(db, t.owner, t.orgId, d.id, { reason: "Client cancelled the order" });
    expect(await code(voidInvoice(db, t.owner, t.orgId, d.id, { reason: "Again" }))).toBe(
      "CONFLICT",
    );
    expect(await getInvoice(db, t.owner, t.orgId, d.id, TODAY)).toMatchObject({
      status: "void",
      number: "INV-0001",
      voidReason: "Client cancelled the order",
      balance: "0.00",
      canVoid: false,
    });
    expect((await t.issue((await t.draft()).id)).number).toBe("INV-0002");
  });

  it("validates lines, dates and links", async () => {
    const t = await setup();
    const other = await setup();
    const make = (extra: object) => code(t.draft(t.owner, extra));
    expect(await make({})).toBe("OK");
    expect(await make({ lines: [] })).toBe("VALIDATION");
    expect(await make({ contactId: "" })).toBe("VALIDATION");
    expect(await make({ contactId: other.client.id })).toBe("VALIDATION"); // another business's client
    expect(await make({ dueDate: "18/12/2026" })).toBe("VALIDATION");
    for (const bad of [
      line("", "1", "10"),
      line("Item", "0", "10"),
      line("Item", "1", "-10"),
      line("Item", "1", "10.999"),
      line("Item", "1", "10", "101"),
    ]) {
      expect(await make({ lines: [line("Fine", "1", "10"), bad] })).toBe("VALIDATION");
    }
    const message = await t
      .draft(t.owner, { lines: [line("Fine", "1", "10"), line("Bad", "x", "10")] })
      .catch((e: Error) => e.message);
    expect(message).toMatch(/^Line 2: /);

    const free = await t.draft(t.owner, { lines: [line("Free sample", "1", "0")] });
    expect(await code(t.issue(free.id))).toBe("VALIDATION"); // nothing to invoice
  });

  it("follows the roles: Finance Manager does everything, Admin and Member nothing", async () => {
    const t = await setup("finance_manager", "admin", "member");
    const fm = t.finance_manager;
    const d = await t.draft(fm);
    expect((await t.issue(d.id, fm)).number).toBe("INV-0001");
    expect(await code(voidInvoice(db, fm, t.orgId, d.id, { reason: "Wrong client" }))).toBe("OK");
    for (const who of [t.admin, t.member]) {
      expect(await code(t.draft(who))).toBe("FORBIDDEN");
      expect(await code(listInvoices(db, who, t.orgId, "all", TODAY))).toBe("FORBIDDEN");
      expect(await code(getInvoice(db, who, t.orgId, d.id, TODAY))).toBe("FORBIDDEN");
    }
  });

  it("lets a Project Manager write drafts for their projects, but not issue them", async () => {
    const t = await setup("project_manager");
    const pm = t.project_manager;
    const mine = await createProject(db, pm, t.orgId, { name: "PM project" });
    const notMine = await createProject(db, t.owner, t.orgId, { name: "Owner project" });

    expect(await code(t.draft(pm))).toBe("FORBIDDEN"); // no project
    expect(await code(t.draft(pm, { projectId: notMine.id }))).toBe("FORBIDDEN");
    const own = await t.draft(pm, { projectId: mine.id });
    const ownersOther = await t.draft(t.owner, { projectId: notMine.id });
    await t.draft(t.owner); // no project at all

    const seen = await listInvoices(db, pm, t.orgId, "all", TODAY);
    expect(seen.invoices.map((i) => i.projectName)).toEqual(["PM project"]);
    expect(seen.canCreate).toBe(true);
    expect(await code(getInvoice(db, pm, t.orgId, ownersOther.id, TODAY))).toBe("NOT_FOUND");

    const detail = await getInvoice(db, pm, t.orgId, own.id, TODAY);
    expect([detail.canEdit, detail.canIssue, detail.canVoid]).toEqual([true, false, false]);
    expect(await code(t.issue(own.id, pm))).toBe("FORBIDDEN");
    // can't move a draft off their projects
    expect(
      await code(
        updateInvoice(db, pm, t.orgId, own.id, {
          contactId: t.client.id,
          projectId: notMine.id,
          dueDate: "2026-12-18",
          lines: [line("Moved", "1", "1")],
        }),
      ),
    ).toBe("FORBIDDEN");

    await t.issue(own.id); // the Owner issues it
    expect(await code(deleteInvoice(db, pm, t.orgId, own.id))).toBe("CONFLICT");
  });

  it("shows what clients owe and what is overdue, by view", async () => {
    const t = await setup();
    const issueWith = async (lines: ReturnType<typeof line>[], dueDate: string) => {
      const d = await t.draft(t.owner, { lines, dueDate });
      await t.issue(d.id, t.owner, "2026-10-01");
      return d.id;
    };
    const late = await issueWith([line("Late", "1", "1,000")], "2026-11-01");
    await issueWith([line("Not yet due", "1", "500.50")], "2026-11-18"); // due today: not overdue
    const cancelled = await issueWith([line("Cancelled", "1", "9,999")], "2026-11-01");
    await voidInvoice(db, t.owner, t.orgId, cancelled, { reason: "Duplicate" });
    await t.draft(); // drafts aren't owed

    const all = await listInvoices(db, t.owner, t.orgId, "all", TODAY);
    expect([all.invoices.length, all.outstanding, all.overdue, all.currency]).toEqual([
      4,
      "1500.50",
      "1000.00",
      "LKR",
    ]);
    expect(all.invoices[0]!.status).toBe("draft"); // drafts first
    const ids = async (view: Parameters<typeof listInvoices>[3]) =>
      (await listInvoices(db, t.owner, t.orgId, view, TODAY)).invoices.map(
        (i) => i.status + (i.overdue ? "!" : ""),
      );
    expect(await ids("draft")).toEqual(["draft"]);
    expect((await ids("unpaid")).sort()).toEqual(["issued", "issued!"]);
    expect(await ids("overdue")).toEqual(["issued!"]);
    expect(await ids("void")).toEqual(["void"]);
    expect(await ids("paid")).toEqual([]);
    expect((await getInvoice(db, t.owner, t.orgId, late, TODAY)).overdue).toBe(true);
    // the filter pills show how many invoices each view holds
    expect(all.counts).toEqual({ all: 4, draft: 1, unpaid: 2, overdue: 1, paid: 0, void: 1 });
  });

  it("keeps businesses apart and protects invoiced clients", async () => {
    const t = await setup();
    const other = await setup();
    const d = await t.draft();
    expect(await code(getInvoice(db, other.owner, other.orgId, d.id, TODAY))).toBe("NOT_FOUND");
    expect(await code(getInvoice(db, other.owner, t.orgId, d.id, TODAY))).toBe("FORBIDDEN");
    expect(await code(issueInvoice(db, other.owner, other.orgId, d.id, { issueDate: TODAY }))).toBe(
      "NOT_FOUND",
    );
    expect(await code(deleteContact(db, t.owner, t.orgId, t.client.id))).toBe("CONFLICT");
  });
});
