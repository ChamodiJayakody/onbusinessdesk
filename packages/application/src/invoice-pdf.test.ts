import { describe, expect, it } from "vitest";
import { invoicePdfModel, type InvoiceDetail } from "./index";

/**
 * Tests for the invoice PDF. No database needed: they build an invoice object by hand.
 *
 * YOUR TURN: the `it.todo` lines below are for you to write. Turn each into an `it(...)`
 * with real expectations, run `pnpm --filter @obd/application exec vitest run src/invoice-pdf.test.ts`,
 * and make sure each one fails if you break the code it checks (then put the code back).
 */

/** An issued LKR 10,000 invoice with one line; pass overrides to change any field. */
function sampleInvoice(overrides: Partial<InvoiceDetail> = {}): InvoiceDetail {
  return {
    id: "00000000-0000-0000-0000-000000000001",
    number: "INV-0007",
    status: "partly_paid",
    overdue: false,
    business: "Viukon Studio",
    contactId: "00000000-0000-0000-0000-000000000002",
    contactName: "Acme Ltd",
    contactEmail: "accounts@acme.test",
    contactPhone: null,
    projectId: null,
    projectName: null,
    issueDate: "2026-11-01",
    dueDate: "2026-11-30",
    currency: "LKR",
    notes: null,
    subtotal: "10000.00",
    tax: "0.00",
    total: "10000.00",
    paid: "2500.50",
    balance: "7499.50",
    voidReason: null,
    lines: [
      {
        description: "Consulting",
        quantity: "4",
        unitPrice: "2500.00",
        taxRate: "0",
        subtotal: "10000.00",
        tax: "0.00",
      },
    ],
    payments: [],
    canEdit: false,
    canIssue: false,
    canVoid: false,
    canRecordPayment: true,
    canReversePayment: true,
    ...overrides,
  };
}

describe("invoice PDF", () => {
  // An example to copy from.
  it("names the file after the number and shows what is still owed", () => {
    const model = invoicePdfModel(sampleInvoice());
    expect(model.fileName).toBe("INV-0007.pdf");
    expect(model.heading).toBe("INVOICE");
    expect(model.billTo).toEqual(["Acme Ltd", "accounts@acme.test"]); // no phone, so no empty line
    expect(model.totals).toEqual([
      { label: "Subtotal", value: "LKR 10,000.00", bold: false },
      { label: "Tax", value: "LKR 0.00", bold: false },
      { label: "Total", value: "LKR 10,000.00", bold: true },
      { label: "Paid", value: "LKR 2,500.50", bold: false },
      { label: "Balance due", value: "LKR 7,499.50", bold: true },
    ]);
    expect(model.banner).toBeNull();
  });

  // Hint: sampleInvoice({ status: "draft", number: null, issueDate: null, paid: "0.00", balance: "0.00" })
  it.todo("heads a draft DRAFT INVOICE, names it draft-invoice.pdf and warns it isn't valid yet");

  // Hint: status "paid", paid = total, balance "0.00". Look for the "Balance due" label.
  it.todo("shows a paid invoice as PAID IN FULL, with no Balance due line");

  it.todo("puts the void reason in the banner of a void invoice");

  // Hint: import toPdfText. Try a Sinhala word, a tab, and an accented Latin letter like "é".
  it.todo("replaces characters the PDF font can't draw with ?");

  // Hint: import renderInvoicePdf, and PDFDocument from "pdf-lib".
  // The first 5 bytes of every PDF are "%PDF-": Buffer.from(bytes.slice(0, 5)).toString()
  // PDFDocument.load(bytes) then .getPageCount() tells you how many pages it has.
  it.todo("makes a real one-page PDF file");

  // Hint: give sampleInvoice 70 lines with Array.from({ length: 70 }, ...)
  it.todo("runs a long invoice over more than one page");
});
