import { createDb, type Db } from "@obd/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createContact } from "./contacts";
import { createEntry, deleteEntry, listCategories } from "./finance";
import { daysBetween, getFinanceDashboard, shiftMonthKey } from "./finance-dashboard";
import { createInvoice, getInvoice, issueInvoice, voidInvoice } from "./invoices";
import { recordPayment, reversePayment } from "./payments";
import { createProject } from "./projects";
import { code, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;
const TODAY = "2026-11-25";

describe("month and day helpers", () => {
  it("moves across year ends and counts days", () => {
    expect(shiftMonthKey("2026-11", -5)).toBe("2026-06");
    expect(shiftMonthKey("2026-01", -1)).toBe("2025-12");
    expect(shiftMonthKey("2026-12", 1)).toBe("2027-01");
    expect(daysBetween("2026-10-31", "2026-11-25")).toBe(25);
    expect(daysBetween("2026-02-28", "2026-03-01")).toBe(1);
    expect(daysBetween("2028-02-28", "2028-03-01")).toBe(2); // leap year
  });
});

describe.skipIf(!url)("finance dashboard", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  /**
   * November 2026 in one business:
   *  in:  payment 4,000 on INV-0001 (project A) + income 5,000 (project A) [+ a reversed payment of 700]
   *  out: Rent 2,000 + Travel 3,000 (project A) [+ a deleted expense of 9,999]
   * Earlier: October income 1,000 and a 1,500 payment (project B); September expense 500 (project B).
   */
  async function setup() {
    const t = await makeTeam(db, "finance_manager", "project_manager", "admin", "member");
    const o = t.owner;
    const client = await createContact(db, o, t.orgId, { name: "Acme Ltd" });
    const a = await createProject(db, o, t.orgId, { name: "Project A" });
    const b = await createProject(db, o, t.orgId, { name: "Project B" });
    const cats = await listCategories(db, o, t.orgId, "expense");
    const cat = (name: string) => cats.find((c) => c.name === name)!.id;
    const entry = (
      kind: "income" | "expense",
      entryDate: string,
      amount: string,
      extra: object = {},
    ) =>
      createEntry(db, o, t.orgId, kind, {
        entryDate,
        amount,
        description: "Test record",
        ...extra,
      });
    const invoice = async (amount: string, dueDate: string, projectId?: string) => {
      const { id } = await createInvoice(db, o, t.orgId, {
        contactId: client.id,
        projectId,
        dueDate,
        lines: [{ description: "Work", quantity: "1", unitPrice: amount, taxRate: "" }],
      });
      await issueInvoice(db, o, t.orgId, id, { issueDate: "2026-10-01" });
      return id;
    };
    const pay = (id: string, amount: string, paymentDate: string) =>
      recordPayment(db, o, t.orgId, id, { paymentDate, amount, method: "cash" });

    const inv1 = await invoice("10,000", "2026-10-31", a.id); // overdue, 6,000 left
    await pay(inv1, "4,000", "2026-11-05");
    const inv2 = await invoice("2,000", "2026-12-15"); // owed, not due yet
    await pay(inv2, "700", "2026-11-06");
    const [reversed] = (await getInvoice(db, o, t.orgId, inv2, TODAY)).payments;
    await reversePayment(db, o, t.orgId, reversed!.id, { reason: "Bounced" });
    const inv3 = await invoice("1,500", "2026-10-31", b.id);
    await pay(inv3, "1,500", "2026-10-20"); // paid in October
    const cancelled = await invoice("50,000", "2026-10-15");
    await voidInvoice(db, o, t.orgId, cancelled, { reason: "Duplicate" });
    await createInvoice(db, o, t.orgId, {
      contactId: client.id,
      dueDate: "2026-10-01",
      lines: [{ description: "Draft", quantity: "1", unitPrice: "99,999", taxRate: "" }],
    });

    await entry("income", "2026-11-10", "5,000", { projectId: a.id });
    await entry("income", "2026-10-10", "1,000");
    await entry("expense", "2026-11-01", "2,000", { categoryId: cat("Rent") });
    await entry("expense", "2026-11-12", "3,000", {
      categoryId: cat("Travel & transport"),
      projectId: a.id,
    });
    await entry("expense", "2026-09-15", "500", { projectId: b.id });
    const gone = await entry("expense", "2026-11-20", "9,999");
    await deleteEntry(db, o, t.orgId, "expense", gone.id);
    return { ...t, inv1 };
  }

  it("adds up a month: money in, money out, what clients owe", async () => {
    const t = await setup();
    const d = await getFinanceDashboard(db, t.owner, t.orgId, { month: "2026-11", today: TODAY });
    expect(d).toMatchObject({
      currency: "LKR",
      paymentsIn: "4000.00",
      otherIncome: "5000.00",
      moneyIn: "9000.00",
      moneyOut: "5000.00",
      net: "4000.00",
      owed: "8000.00", // 6,000 on INV-0001 + 2,000 on INV-0002 (its payment was reversed)
      overdue: "6000.00",
      overdueCount: 1,
    });
    expect(d.overdueInvoices).toEqual([
      {
        id: t.inv1,
        number: "INV-0001",
        contactName: "Acme Ltd",
        dueDate: "2026-10-31",
        daysOverdue: 25,
        balance: "6000.00",
      },
    ]);
    expect(d.expensesByCategory).toEqual([
      { name: "Travel & transport", total: "3000.00" },
      { name: "Rent", total: "2000.00" },
    ]);
    expect(d.trend.map((m) => [m.month, m.moneyIn, m.moneyOut])).toEqual([
      ["2026-06", "0.00", "0.00"],
      ["2026-07", "0.00", "0.00"],
      ["2026-08", "0.00", "0.00"],
      ["2026-09", "0.00", "500.00"],
      ["2026-10", "2500.00", "0.00"],
      ["2026-11", "9000.00", "5000.00"],
    ]);
    expect(d.projects.map((p) => [p.name, p.moneyIn, p.moneyOut, p.profit])).toEqual([
      ["Project A", "9000.00", "3000.00", "6000.00"],
      ["Project B", "1500.00", "500.00", "1000.00"],
    ]);
  });

  it("shows a loss as a negative number, and other months on their own", async () => {
    const t = await setup();
    const sep = await getFinanceDashboard(db, t.owner, t.orgId, { month: "2026-09", today: TODAY });
    expect([sep.moneyIn, sep.moneyOut, sep.net, sep.expensesByCategory]).toEqual([
      "0.00",
      "500.00",
      "-500.00",
      [{ name: "No category", total: "500.00" }],
    ]);
    expect(sep.owed).toBe("8000.00"); // what's owed is always "as of today"
    expect(sep.trend.at(-1)!.month).toBe("2026-09");
  });

  it("is for the Owner and Finance Manager only", async () => {
    const t = await setup();
    const opts = { month: "2026-11", today: TODAY };
    expect(await code(getFinanceDashboard(db, t.finance_manager, t.orgId, opts))).toBe("OK");
    for (const who of [t.project_manager, t.admin, t.member]) {
      expect(await code(getFinanceDashboard(db, who, t.orgId, opts))).toBe("FORBIDDEN");
    }
    expect(
      await code(getFinanceDashboard(db, t.owner, t.orgId, { month: "2026-13", today: TODAY })),
    ).toBe("VALIDATION");
    // another business sees none of it
    const other = await makeTeam(db);
    const empty = await getFinanceDashboard(db, other.owner, other.orgId, opts);
    expect([empty.moneyIn, empty.moneyOut, empty.owed, empty.projects]).toEqual([
      "0.00",
      "0.00",
      "0.00",
      [],
    ]);
  });
});
