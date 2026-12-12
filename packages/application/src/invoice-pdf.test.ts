import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { invoicePdfModel, renderInvoicePdf, toPdfText, type InvoiceDetail } from "./index";

/**
 * Tests for the invoice PDF. No database needed: they build an invoice object by hand.
 * Two layers are tested: the page model (what text goes on the PDF) and the real file.
 */

/** An issued LKR 10,000 invoice with one line; pass overrides to change any field. */
function sampleInvoice(overrides: Partial<InvoiceDetail> = {}): InvoiceDetail {
  return {
    id: "00000000-0000-0000-0000-000000000001",
    number: "INV-0007",
    status: "partly_paid",
    overdue: false,
    business: "Viukon Studio",
    taxInvoice: false,
    templateKey: "standard",
    look: {
      key: "standard",
      name: "Standard invoice",
      kind: "standard",
      title: "Invoice",
      accentColor: null,
      showLogo: true,
      showAmountInWords: false,
      footer: null,
    },
    supplyDate: null,
    seller: { name: "Viukon Studio", tin: null, address: null, phone: null },
    buyer: { name: "Acme Ltd", tin: null, address: null, phone: null },
    totalInWords: "Sri Lanka Rupees Ten Thousand Only",
    contactId: "00000000-0000-0000-0000-000000000002",
    contactName: "Acme Ltd",
    contactEmail: "accounts@acme.test",
    contactPhone: null,
    projectId: null,
    projectName: null,
    projectColor: null,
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

  it("heads a draft DRAFT INVOICE, names it draft-invoice.pdf and warns it isn't valid yet", () => {
    const m = invoicePdfModel(
      sampleInvoice({
        status: "draft",
        number: null,
        issueDate: null,
        paid: "0.00",
        balance: "0.00",
      }),
    );
    expect([m.heading, m.fileName, m.number]).toEqual(["DRAFT INVOICE", "draft-invoice.pdf", null]);
    expect(m.banner).toMatch(/^DRAFT/);
    expect(m.dates[0]).toEqual(["Invoice date", "Not issued yet"]);
    expect(m.totals.map((t) => t.label)).toEqual(["Subtotal", "Tax", "Total"]);
  });

  it("shows a paid invoice as PAID IN FULL, with no Balance due line", () => {
    const m = invoicePdfModel(sampleInvoice({ status: "paid", paid: "10000.00", balance: "0.00" }));
    expect(m.banner).toBe("PAID IN FULL");
    expect(m.totals.map((t) => t.label)).toEqual(["Subtotal", "Tax", "Total", "Paid"]);
  });

  it("puts the void reason in the banner of a void invoice", () => {
    const m = invoicePdfModel(
      sampleInvoice({
        status: "void",
        paid: "0.00",
        balance: "0.00",
        voidReason: "Client cancelled",
      }),
    );
    expect(m.banner).toBe("VOID - Client cancelled");
  });

  it("replaces characters the PDF font can't draw with ?", () => {
    // the tab becomes a space, "é" is a Latin letter so it stays,
    // and the Sinhala word ශ්‍රී is 5 characters to the computer, so it becomes 5 "?"
    expect(toPdfText("Café\tශ්‍රී")).toBe("Café ?????");
  });

  it("makes a real one-page PDF file", async () => {
    const bytes = await renderInvoicePdf(sampleInvoice());
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });

  it("runs a long invoice over more than one page", async () => {
    const line = sampleInvoice().lines[0]!;
    const bytes = await renderInvoicePdf(
      sampleInvoice({ lines: Array.from({ length: 70 }, () => line) }),
    );
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(1);
  });
  it("prints a Sri Lankan tax invoice with both TINs, both dates, VAT and the total in words", () => {
    const m = invoicePdfModel(
      sampleInvoice({
        number: "26JUL_MAIN_00001",
        taxInvoice: true,
        look: {
          ...sampleInvoice().look,
          key: "lk_vat",
          kind: "lk_vat",
          name: "Sri Lanka tax invoice",
        },
        supplyDate: "2026-10-28",
        subtotal: "10000.00",
        tax: "1800.00",
        total: "11800.00",
        seller: {
          name: "Viukon Studio",
          tin: "123456789",
          address: "12 Galle Rd, Colombo 3",
          phone: "011 234 5678",
        },
        buyer: { name: "Acme Ltd", tin: null, address: "5 Main St, Kandy", phone: null },
        totalInWords: "Sri Lanka Rupees Eleven Thousand Eight Hundred Only",
      }),
    );
    expect(m.heading).toBe("TAX INVOICE");
    expect(m.businessLines).toEqual([
      "TIN: 123456789",
      "12 Galle Rd, Colombo 3",
      "Tel: 011 234 5678",
    ]);
    expect(m.billTo).toContain("TIN: not provided");
    expect(m.dates.map(([l]) => l)).toEqual(["Invoice date", "Date of supply", "Due date"]);
    expect(m.totals.map((t) => t.label).slice(0, 3)).toEqual([
      "Value of supply (excl. VAT)",
      "VAT",
      "Total (incl. VAT)",
    ]);
    expect(m.inWords).toContain("Eleven Thousand Eight Hundred");
  });
  it("uses the template's title, colour, footer and amount in words", async () => {
    const look = {
      ...sampleInvoice().look,
      key: "x",
      title: "Bill",
      accentColor: "#0a7d5a",
      showAmountInWords: true,
      footer: "Bank: Commercial Bank 1234567890",
    };
    const m = invoicePdfModel(sampleInvoice({ look }));
    expect(m.heading).toBe("BILL");
    expect(m.accent).toBe("#0a7d5a");
    expect(m.footer).toBe("Bank: Commercial Bank 1234567890");
    expect(m.inWords).toBe("Sri Lanka Rupees Ten Thousand Only");
    expect(invoicePdfModel(sampleInvoice()).inWords).toBeNull();
    // a real file with a footer, and a broken logo is skipped instead of failing
    const bytes = await renderInvoicePdf(sampleInvoice({ look }), "data:image/png;base64,AAAA");
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });
});
