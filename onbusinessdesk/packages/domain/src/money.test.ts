import { describe, expect, it } from "vitest";
import { formatMoney, Money, MoneyError } from "./money";

describe("Money", () => {
  it("parses decimals into minor units", () => {
    expect(Money.parse("1250.50", "LKR").minor).toBe(125050n);
    expect(Money.parse("7", "LKR").minor).toBe(700n);
    expect(Money.parse("0.1", "LKR").minor).toBe(10n);
  });

  it("adds without floating-point errors", () => {
    const sum = Money.parse("0.10", "LKR").plus(Money.parse("0.20", "LKR"));
    expect(sum.toDecimalString()).toBe("0.30");
  });

  it("refuses to mix currencies", () => {
    expect(() => Money.parse("1", "LKR").plus(Money.parse("1", "USD"))).toThrow(MoneyError);
  });

  it("rejects bad input", () => {
    expect(() => Money.parse("12.345", "LKR")).toThrow(MoneyError);
    expect(() => Money.parse("abc", "LKR")).toThrow(MoneyError);
    expect(() => Money.of(1n, "lkr")).toThrow(MoneyError);
  });

  it("compares and formats", () => {
    const a = Money.parse("100", "LKR");
    const b = Money.parse("25.50", "LKR");
    expect(a.gt(b)).toBe(true);
    expect(a.minus(b).toDecimalString()).toBe("74.50");
    expect(b.minus(a).isNegative()).toBe(true);
  });

  it("formats amounts for people to read", () => {
    expect(formatMoney("1250.5", "LKR")).toBe("LKR 1,250.50");
    expect(formatMoney("1234567.05", "LKR")).toBe("LKR 1,234,567.05");
    expect(formatMoney("0.30", "LKR")).toBe("LKR 0.30");
    expect(formatMoney("-75.20", "LKR")).toBe("-LKR 75.20");
    expect(formatMoney("999999999999.99", "USD")).toBe("USD 999,999,999,999.99"); // no float rounding
  });
});
