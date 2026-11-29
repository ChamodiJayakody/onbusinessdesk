import { describe, expect, it } from "vitest";
import {
  formatQuantity,
  formatTaxRate,
  invoiceNumber,
  invoiceTotals,
  isInvoiceOverdue,
  lineAmounts,
  parseQuantity,
  parseTaxRate,
  parseUnitPrice,
  statusAfterPayments,
} from "./invoice";

describe("invoice math", () => {
  it("parses quantities, prices and tax rates", () => {
    expect(parseQuantity("2")).toBe(200n);
    expect(parseQuantity("1.5")).toBe(150n);
    expect(parseQuantity("1,000")).toBe(100_000n);
    for (const bad of ["0", "-1", "1.234", "abc", "", "1000001"])
      expect(() => parseQuantity(bad)).toThrow();
    expect(parseUnitPrice("12,500.50")).toBe(1_250_050n);
    expect(parseUnitPrice("0")).toBe(0n);
    for (const bad of ["-5", "1.999", "x"]) expect(() => parseUnitPrice(bad)).toThrow();
    expect(parseTaxRate("18")).toBe(1800);
    expect(parseTaxRate("2.5%")).toBe(250);
    expect(parseTaxRate("")).toBe(0);
    for (const bad of ["101", "-1", "18.125"]) expect(() => parseTaxRate(bad)).toThrow();
  });

  it("rounds half up once per line, and adds lines exactly", () => {
    // 3 × 33.33 = 99.99; 18 % tax = 17.9982 → 18.00
    expect(lineAmounts(300n, 3333n, 1800)).toEqual({ subtotal: 9999n, tax: 1800n, total: 11799n });
    // 1.5 × 0.05 = 0.075 → 0.08
    expect(lineAmounts(150n, 5n, 0).subtotal).toBe(8n);
    // 2.5 % of 0.20 = 0.005 → 0.01
    expect(lineAmounts(100n, 20n, 250).tax).toBe(1n);
    const lines = [lineAmounts(100n, 10n, 0), lineAmounts(100n, 20n, 0)];
    expect(invoiceTotals(lines)).toEqual({ subtotal: 30n, tax: 0n, total: 30n }); // 0.10 + 0.20 = 0.30 exactly
    expect(invoiceTotals([])).toEqual({ subtotal: 0n, tax: 0n, total: 0n });
  });

  it("formats numbers and statuses for display", () => {
    expect(formatQuantity(150n)).toBe("1.5");
    expect(formatQuantity(200n)).toBe("2");
    expect(formatQuantity(5n)).toBe("0.05");
    expect(formatTaxRate(1800)).toBe("18");
    expect(formatTaxRate(250)).toBe("2.5");
    expect(invoiceNumber(7)).toBe("INV-0007");
    expect(invoiceNumber(12345)).toBe("INV-12345");
    expect(isInvoiceOverdue("issued", "2026-11-17", "2026-11-18")).toBe(true);
    expect(isInvoiceOverdue("issued", "2026-11-18", "2026-11-18")).toBe(false);
    expect(isInvoiceOverdue("draft", "2026-01-01", "2026-11-18")).toBe(false);
    expect(isInvoiceOverdue("paid", "2026-01-01", "2026-11-18")).toBe(false);
  });

  it("works out the status from what has been paid", () => {
    expect(statusAfterPayments(10000n, 0n)).toBe("issued");
    expect(statusAfterPayments(10000n, 1n)).toBe("partly_paid");
    expect(statusAfterPayments(10000n, 9999n)).toBe("partly_paid");
    expect(statusAfterPayments(10000n, 10000n)).toBe("paid");
    expect(() => statusAfterPayments(10000n, 10001n)).toThrow();
    expect(() => statusAfterPayments(10000n, -1n)).toThrow();
  });
});
