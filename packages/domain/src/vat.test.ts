import { describe, expect, it } from "vitest";
import {
  amountInWords,
  cleanTin,
  isSeriesCode,
  isTin,
  numberInWords,
  taxInvoiceNumber,
} from "./vat";

describe("Sri Lanka tax invoices", () => {
  it("builds the IRD serial number", () => {
    expect(taxInvoiceNumber("2026-07-15", "MAIN", 1)).toBe("26JUL_MAIN_00001");
    expect(taxInvoiceNumber("2027-01-02", "BR03", 1245)).toBe("27JAN_BR03_01245");
    expect(() => taxInvoiceNumber("2026-07-15", "br 3", 1)).toThrow();
    expect(() => taxInvoiceNumber("2026-07-15", "MAIN", 0)).toThrow();
  });
  it("checks TINs and series codes", () => {
    expect(isTin(cleanTin("123 456-789"))).toBe(true);
    expect(isTin("12345678")).toBe(false);
    expect(isTin("12345678X")).toBe(false);
    expect(isSeriesCode("MAIN")).toBe(true);
    expect(isSeriesCode("A".repeat(16))).toBe(false);
    expect(isSeriesCode("main")).toBe(false);
  });
  it("writes amounts in words", () => {
    expect(numberInWords(0n)).toBe("Zero");
    expect(numberInWords(1234567n)).toBe(
      "One Million Two Hundred Thirty Four Thousand Five Hundred Sixty Seven",
    );
    expect(amountInWords(531050n)).toBe(
      "Sri Lanka Rupees Five Thousand Three Hundred Ten and Cents Fifty Only",
    );
    expect(amountInWords(100000n)).toBe("Sri Lanka Rupees One Thousand Only");
  });
});
