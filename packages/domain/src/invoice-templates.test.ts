import { describe, expect, it } from "vitest";
import {
  BUILT_IN_TEMPLATES,
  builtInTemplate,
  invoiceHeading,
  snapshotOf,
} from "./invoice-templates";
import { taxInvoiceNumber } from "./vat";

describe("invoice templates", () => {
  it("has the two built-in templates", () => {
    expect(BUILT_IN_TEMPLATES.map((t) => t.key)).toEqual(["standard", "lk_vat"]);
    expect(builtInTemplate("lk_vat")?.showAmountInWords).toBe(true);
    expect(builtInTemplate("nope")).toBeUndefined();
  });
  it("always calls a tax invoice TAX INVOICE, whatever its title", () => {
    expect(invoiceHeading({ kind: "lk_vat", title: "Bill" }, false)).toBe("TAX INVOICE");
    expect(invoiceHeading({ kind: "lk_vat", title: "Bill" }, true)).toBe("DRAFT TAX INVOICE");
    expect(invoiceHeading({ kind: "standard", title: "Bill" }, false)).toBe("BILL");
    expect(invoiceHeading({ kind: "standard", title: "  " }, false)).toBe("INVOICE");
  });
  it("freezes only the look", () => {
    const snap = snapshotOf(builtInTemplate("standard")!);
    expect(snap).not.toHaveProperty("defaultNotes");
    expect(snap).not.toHaveProperty("builtIn");
    expect(snap.kind).toBe("standard");
  });
  it("numbers tax invoices the IRD way: YYMMM_QQQQ_XXXXX", () => {
    expect(taxInvoiceNumber("2026-10-15", "BR03", 1)).toBe("26OCT_BR03_00001");
    expect(taxInvoiceNumber("2027-01-02", "MAIN", 123456)).toBe("27JAN_MAIN_123456");
  });
});
