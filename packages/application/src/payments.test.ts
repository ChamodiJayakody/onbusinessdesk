import { createDb, type Db } from "@obd/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createContact } from "./contacts";
import { createInvoice, getInvoice, issueInvoice, listInvoices, voidInvoice } from "./invoices";
import type { Actor } from "./organizations";
import { listPayments, recordPayment, reversePayment } from "./payments";
import { createProject } from "./projects";
import { code, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;
const TODAY = "2026-11-24";

describe.skipIf(!url)("payments", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 6 }));
  });
  afterAll(async () => {
    await close();
  });

  /** A business with one issued invoice of LKR 10,000.00 (issued 2026-11-01). */
  async function setup<R extends string>(...roles: R[]) {
    const t = await makeTeam(db, ...roles);
    const client = await createContact(db, t.owner, t.orgId, { name: "Acme Ltd" });
    const newInvoice = async (extra: object = {}, issue = true) => {
      const { id } = await createInvoice(db, t.owner, t.orgId, {
        contactId: client.id,
        dueDate: "2026-11-30",
        lines: [{ description: "Consulting", quantity: "4", unitPrice: "2,500", taxRate: "" }],
        ...extra,
      });
      if (issue) await issueInvoice(db, t.owner, t.orgId, id, { issueDate: "2026-11-01" });
      return id;
    };
    const invoiceId = await newInvoice();
    const pay = (
      amount: string,
      who: Actor = t.owner,
      id = invoiceId,
      paymentDate = "2026-11-10",
    ) =>
      recordPayment(db, who, t.orgId, id, {
        paymentDate,
        amount,
        method: "bank_transfer",
        reference: "TT-1",
      });
    const detail = (who: Actor = t.owner, id = invoiceId) =>
      getInvoice(db, who, t.orgId, id, TODAY);
    return { ...t, client, invoiceId, newInvoice, pay, detail };
  }

  it("takes an invoice from issued to partly paid to paid", async () => {
    const t = await setup();
    expect(await t.pay("2,500.50")).toEqual({ status: "partly_paid", balance: "7499.50" });
    expect(await t.detail()).toMatchObject({
      status: "partly_paid",
      paid: "2500.50",
      balance: "7499.50",
      canRecordPayment: true,
      canVoid: false, // it has a payment
    });
    expect(await t.pay("7499.50")).toEqual({ status: "paid", balance: "0.00" });
    const paid = await t.detail();
    expect([paid.status, paid.balance, paid.canRecordPayment, paid.overdue]).toEqual([
      "paid",
      "0.00",
      false,
      false,
    ]);
    expect(paid.payments.map((p) => [p.amount, p.method, p.reference, p.reversed])).toEqual([
      ["2500.50", "bank_transfer", "TT-1", false],
      ["7499.50", "bank_transfer", "TT-1", false],
    ]);
    expect(await code(t.pay("1"))).toBe("CONFLICT"); // nothing left to pay

    const list = await listInvoices(db, t.owner, t.orgId, "paid", TODAY);
    expect(list.invoices.map((i) => i.status)).toEqual(["paid"]);
    expect(list.outstanding).toBe("0.00");
  });

  it("refuses overpayments, early dates, drafts and void invoices", async () => {
    const t = await setup();
    expect(await code(t.pay("10,000.01"))).toBe("VALIDATION");
    const message = await t.pay("20000").catch((e: Error) => e.message);
    expect(message).toBe("That's more than the LKR 10000.00 still owed.");
    for (const amount of ["0", "-5", "1.234", "abc", ""])
      expect(await code(t.pay(amount))).toBe("VALIDATION");
    expect(await code(t.pay("100", t.owner, t.invoiceId, "2026-10-31"))).toBe("VALIDATION"); // before issue
    expect(
      await code(
        recordPayment(db, t.owner, t.orgId, t.invoiceId, {
          paymentDate: "2026-11-10",
          amount: "1",
          method: "bitcoin",
        }),
      ),
    ).toBe("VALIDATION");

    const draft = await t.newInvoice({}, false);
    expect(await code(t.pay("100", t.owner, draft))).toBe("CONFLICT");
    const cancelled = await t.newInvoice();
    await voidInvoice(db, t.owner, t.orgId, cancelled, { reason: "Duplicate" });
    expect(await code(t.pay("100", t.owner, cancelled))).toBe("CONFLICT");
  });

  it("reverses a payment: the invoice goes back, the payment stays in the history", async () => {
    const t = await setup();
    await t.pay("4,000");
    await t.pay("6,000");
    const [first, second] = (await t.detail()).payments;
    expect(await code(reversePayment(db, t.owner, t.orgId, second!.id, { reason: "" }))).toBe(
      "VALIDATION",
    );
    expect(
      await reversePayment(db, t.owner, t.orgId, second!.id, { reason: "Cheque bounced" }),
    ).toEqual({
      status: "partly_paid",
    });
    expect(await code(reversePayment(db, t.owner, t.orgId, second!.id, { reason: "Again" }))).toBe(
      "CONFLICT",
    );
    expect((await t.detail()).balance).toBe("6000.00");

    const nov = await listPayments(db, t.owner, t.orgId, { from: "2026-11-01", to: "2026-11-30" });
    expect(nov.payments.map((p) => [p.amount, p.reversed, p.reverseReason])).toEqual([
      ["6000.00", true, "Cheque bounced"], // same date: the later one first
      ["4000.00", false, null],
    ]);
    expect([nov.total, nov.currency, nov.canReverse]).toEqual(["4000.00", "LKR", true]);
    expect(nov.payments[0]).toMatchObject({ invoiceNumber: "INV-0001", contactName: "Acme Ltd" });

    // with every payment reversed the invoice is plain "issued" again, and can be voided
    await reversePayment(db, t.owner, t.orgId, first!.id, { reason: "Wrong invoice" });
    expect((await t.detail()).status).toBe("issued");
    expect(
      await code(voidInvoice(db, t.owner, t.orgId, t.invoiceId, { reason: "Re-issued" })),
    ).toBe("OK");
  });

  it("never lets two payments at the same moment pay more than the total", async () => {
    const t = await setup();
    const results = await Promise.all([
      code(t.pay("10,000")),
      code(t.pay("10,000")),
      code(t.pay("10,000")),
    ]);
    // the first one in pays it all; the others wait for the lock, then find it already paid
    expect(results.sort()).toEqual(["CONFLICT", "CONFLICT", "OK"]);
    const d = await t.detail();
    expect([d.status, d.paid, d.payments.length]).toEqual(["paid", "10000.00", 1]);
  });

  it("follows the roles: Owner and Finance Manager only", async () => {
    const t = await setup("finance_manager", "project_manager", "admin", "member");
    expect((await t.pay("100", t.finance_manager)).status).toBe("partly_paid");
    const [p] = (await t.detail()).payments;
    for (const who of [t.project_manager, t.admin, t.member]) {
      expect(await code(t.pay("100", who))).toBe("FORBIDDEN");
      expect(await code(reversePayment(db, who, t.orgId, p!.id, { reason: "Nope" }))).toBe(
        "FORBIDDEN",
      );
      expect(await code(listPayments(db, who, t.orgId))).toBe("FORBIDDEN");
    }
    expect(
      await code(reversePayment(db, t.finance_manager, t.orgId, p!.id, { reason: "Typo" })),
    ).toBe("OK");

    // a Project Manager sees their project's invoice, but not its payments or the buttons
    const pm = t.project_manager;
    const project = await createProject(db, pm, t.orgId, { name: "PM project" });
    const onProject = await t.newInvoice({ projectId: project.id });
    await t.pay("500", t.owner, onProject);
    const seen = await t.detail(pm, onProject);
    expect([seen.status, seen.payments, seen.canRecordPayment, seen.canReversePayment]).toEqual([
      "partly_paid",
      [],
      false,
      false,
    ]);
  });

  it("keeps businesses apart", async () => {
    const t = await setup();
    const other = await setup();
    await t.pay("100");
    const [p] = (await t.detail()).payments;
    expect(await code(other.pay("100", other.owner, t.invoiceId))).toBe("NOT_FOUND");
    expect(
      await code(reversePayment(db, other.owner, other.orgId, p!.id, { reason: "Hack" })),
    ).toBe("NOT_FOUND");
    expect((await listPayments(db, other.owner, other.orgId)).payments).toEqual([]);
  });
});
