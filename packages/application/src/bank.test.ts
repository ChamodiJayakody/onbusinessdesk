import { createDb, type Db } from "@obd/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  confirmBankSuggestions,
  getStatement,
  ignoreBankLine,
  importStatement,
  listStatements,
  matchBankLine,
  payInvoiceFromBankLine,
  recordBankLine,
  undoBankLine,
  uploadStatement,
} from "./bank";
import { createContact } from "./contacts";
import { createEntry, listEntries } from "./finance";
import { createInvoice, getInvoice, issueInvoice } from "./invoices";
import { recordPayment } from "./payments";
import { code, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;

const CSV = [
  "Commercial Bank of Ceylon PLC",
  "Txn Date,Description,Withdrawals,Deposits,Balance",
  ',Balance B/F,,,"500,000.00"',
  '01/12/2026,CEB ELECTRICITY BILL,"12,450.00",,"487,550.00"',
  '03/12/2026,CEFT ISLAND FOODS INV-0001,,"90,000.00","577,550.00"',
  '03/12/2026,CEFT GREEN MART,,"45,000.00","622,550.00"',
  "04/12/2026,SERVICE CHARGE,50.00,,622500.00",
  '05/12/2026,TRANSFER TO SAVINGS,"100,000.00",,"522,500.00"',
].join("\n");

describe.skipIf(!url)("bank statements", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  async function setup() {
    const t = await makeTeam(db, "finance_manager", "member");
    const island = await createContact(db, t.owner, t.orgId, { name: "Island Foods" });
    const green = await createContact(db, t.owner, t.orgId, { name: "Green Mart" });
    const line = (amount: string) => [
      { description: "Work", quantity: "1", unitPrice: amount, taxRate: "" },
    ];
    const a = await createInvoice(db, t.owner, t.orgId, {
      contactId: island.id,
      dueDate: "2026-12-31",
      lines: line("90000"),
    });
    await issueInvoice(db, t.owner, t.orgId, a.id, { issueDate: "2026-11-20" });
    const b = await createInvoice(db, t.owner, t.orgId, {
      contactId: green.id,
      dueDate: "2026-12-31",
      lines: line("45000"),
    });
    await issueInvoice(db, t.owner, t.orgId, b.id, { issueDate: "2026-11-21" });
    // Green Mart's payment was already recorded by hand
    await recordPayment(db, t.owner, t.orgId, b.id, {
      paymentDate: "2026-12-02",
      amount: "45000",
      method: "bank_transfer",
    });
    // so was the electricity bill
    const bill = await createEntry(db, t.owner, t.orgId, "expense", {
      entryDate: "2026-12-01",
      amount: "12,450",
      description: "Electricity",
    });
    return { ...t, a, b, bill };
  }

  async function imported(t: Awaited<ReturnType<typeof setup>>) {
    const { id } = await uploadStatement(db, t.finance_manager, t.orgId, {
      accountName: "Commercial Bank current",
      fileName: "statement-dec.csv",
      text: CSV,
    });
    const mapping = await getStatement(db, t.finance_manager, t.orgId, id);
    expect(mapping.status).toBe("mapping");
    expect(mapping.preview!.mapping).toMatchObject({ money: "split", dateFormat: "DD/MM/YYYY" });
    expect(mapping.preview!.sample).toHaveLength(5);
    const r = await importStatement(db, t.finance_manager, t.orgId, id, mapping.preview!.mapping);
    expect(r).toMatchObject({ imported: 5, skipped: 0 });
    return id;
  }

  it("imports a statement, suggests matches and records what's new", async () => {
    const t = await setup();
    const id = await imported(t);
    let s = await getStatement(db, t.finance_manager, t.orgId, id);
    expect(s.totals).toEqual({ moneyIn: "135000.00", moneyOut: "112500.00" });
    const by = (d: string) => s.lines.find((l) => l.description === d)!;
    expect(by("CEB ELECTRICITY BILL").suggestion).toMatchObject({ kind: "expense", id: t.bill.id });
    expect(by("CEFT GREEN MART").suggestion).toMatchObject({ kind: "payment" });
    expect(by("CEFT ISLAND FOODS INV-0001").suggestion).toMatchObject({
      kind: "invoice",
      id: t.a.id,
      strong: true,
    });
    expect(by("SERVICE CHARGE").suggestion).toBeNull();

    // confirm the two existing-record matches in one go
    expect(await confirmBankSuggestions(db, t.finance_manager, t.orgId, id)).toEqual({
      matched: 2,
    });

    // pay the invoice from its bank line
    await payInvoiceFromBankLine(
      db,
      t.finance_manager,
      t.orgId,
      by("CEFT ISLAND FOODS INV-0001").id,
      t.a.id,
    );
    const inv = await getInvoice(db, t.owner, t.orgId, t.a.id, "2026-12-07");
    expect(inv.status).toBe("paid");

    // record the bank charge as an expense, ignore the transfer
    await recordBankLine(db, t.finance_manager, t.orgId, by("SERVICE CHARGE").id, {
      as: "expense",
      description: "Bank service charge",
    });
    await ignoreBankLine(db, t.finance_manager, t.orgId, by("TRANSFER TO SAVINGS").id);

    s = await getStatement(db, t.finance_manager, t.orgId, id);
    expect(s.counts).toEqual({ new: 0, matched: 2, recorded: 2, ignored: 1 });
    const charge = s.lines.find((l) => l.description === "SERVICE CHARGE")!;
    expect(charge.linked).toMatchObject({ kind: "expense", label: "Expense: Bank service charge" });
    const expenses = await listEntries(db, t.owner, t.orgId, "expense");
    expect(expenses.entries.map((e) => e.description).sort()).toEqual([
      "Bank service charge",
      "Electricity",
    ]);
    expect((await listStatements(db, t.owner, t.orgId)).imports[0]).toMatchObject({
      todo: 0,
      lineCount: 5,
    });

    // undo puts a line back; the record made from it stays
    await undoBankLine(db, t.finance_manager, t.orgId, charge.id);
    s = await getStatement(db, t.finance_manager, t.orgId, id);
    expect(s.counts.new).toBe(1);
  });

  it("refuses wrong matches, double matches, duplicates and people without access", async () => {
    const t = await setup();
    const id = await imported(t);
    const s = await getStatement(db, t.owner, t.orgId, id);
    const charge = s.lines.find((l) => l.description === "SERVICE CHARGE")!;
    const bill = s.lines.find((l) => l.description === "CEB ELECTRICITY BILL")!;
    // different amount
    expect(
      await code(
        matchBankLine(db, t.owner, t.orgId, charge.id, { kind: "expense", id: t.bill.id }),
      ),
    ).toBe("VALIDATION");
    // money out can't be income
    expect(
      await code(
        recordBankLine(db, t.owner, t.orgId, charge.id, { as: "income", description: "Fee" }),
      ),
    ).toBe("VALIDATION");
    await matchBankLine(db, t.owner, t.orgId, bill.id, { kind: "expense", id: t.bill.id });
    expect(await code(ignoreBankLine(db, t.owner, t.orgId, bill.id))).toBe("CONFLICT");

    // the same file again: every line is skipped
    const again = await uploadStatement(db, t.owner, t.orgId, {
      accountName: "Commercial Bank current",
      fileName: "statement-dec.csv",
      text: CSV,
    });
    const m = (await getStatement(db, t.owner, t.orgId, again.id)).preview!.mapping;
    expect(await importStatement(db, t.owner, t.orgId, again.id, m)).toMatchObject({
      imported: 0,
      skipped: 5,
    });

    expect(
      await code(
        uploadStatement(db, t.owner, t.orgId, {
          accountName: "BOC",
          fileName: "statement.pdf",
          text: "x",
        }),
      ),
    ).toBe("VALIDATION");
    expect(
      await code(
        uploadStatement(db, t.member, t.orgId, {
          accountName: "BOC",
          fileName: "s.csv",
          text: CSV,
        }),
      ),
    ).toBe("FORBIDDEN");
    expect(await code(getStatement(db, t.member, t.orgId, id))).toBe("FORBIDDEN");
  });
});
