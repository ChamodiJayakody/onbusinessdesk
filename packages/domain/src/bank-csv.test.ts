import { describe, expect, it } from "vitest";
import {
  guessDateFormat,
  guessMapping,
  lineFingerprints,
  parseBankAmount,
  parseBankDate,
  parseCsv,
  readStatement,
} from "./bank-csv";

describe("bank statement CSV", () => {
  it("reads CSV cells, quotes and other separators", () => {
    expect(parseCsv('a,"b, c","say ""hi"""\r\n1,2,3\n\n')).toEqual([
      ["a", "b, c", 'say "hi"'],
      ["1", "2", "3"],
    ]);
    expect(parseCsv("Date;Amount\n07/12/2026;100")).toEqual([
      ["Date", "Amount"],
      ["07/12/2026", "100"],
    ]);
  });

  it("reads dates and money the way banks write them", () => {
    expect(parseBankDate("07/12/2026", "DD/MM/YYYY")).toBe("2026-12-07");
    expect(parseBankDate("12/07/2026", "MM/DD/YYYY")).toBe("2026-12-07");
    expect(parseBankDate("07-Dec-26", "DD-MMM-YYYY")).toBe("2026-12-07");
    expect(parseBankDate("2026-12-07 10:15:00", "YYYY-MM-DD")).toBe("2026-12-07");
    expect(parseBankDate("31/02/2026", "DD/MM/YYYY")).toBeNull();
    expect(guessDateFormat(["03/12/2026", "25/12/2026"])).toBe("DD/MM/YYYY");
    expect(guessDateFormat(["12/25/2026"])).toBe("MM/DD/YYYY");

    expect(parseBankAmount("1,250.50")).toBe(125050n);
    expect(parseBankAmount("(1,250.50)")).toBe(-125050n);
    expect(parseBankAmount("1,250.50 DR")).toBe(-125050n);
    expect(parseBankAmount("Rs. 99.5 CR")).toBe(9950n);
    expect(parseBankAmount("-20")).toBe(-2000n);
    expect(parseBankAmount("")).toBeNull();
    expect(parseBankAmount("abc")).toBe("invalid");
  });

  it("finds the columns of a Sri Lankan style statement and reads its lines", () => {
    const csv = [
      "Commercial Bank of Ceylon PLC",
      "Account,1234567890",
      "",
      "Txn Date,Value Date,Description,Withdrawals,Deposits,Balance",
      ',,Balance B/F,,,"100,000.00"',
      '01/12/2026,01/12/2026,CEB BILL PAYMENT,"12,450.00",,"87,550.00"',
      '03/12/2026,03/12/2026,CEFT ISLAND FOODS INV-0004,,"90,000.00","177,550.00"',
      "03/12/2026,03/12/2026,SERVICE CHARGE,50.00,,177500.00",
      "03/12/2026,03/12/2026,SERVICE CHARGE,50.00,,177450.00",
      ",,Total,12550.00,90000.00,",
    ].join("\n");
    const rows = parseCsv(csv);
    const m = guessMapping(rows)!;
    expect(m).toMatchObject({
      headerRow: 2,
      date: 0,
      description: 2,
      money: "split",
      debit: 3,
      credit: 4,
      balance: 5,
      dateFormat: "DD/MM/YYYY",
    });
    const { lines, problems } = readStatement(rows, m);
    expect(problems).toEqual([]);
    expect(lines.map((l) => [l.date, l.amountMinor, l.description])).toEqual([
      ["2026-12-01", -1245000n, "CEB BILL PAYMENT"],
      ["2026-12-03", 9000000n, "CEFT ISLAND FOODS INV-0004"],
      ["2026-12-03", -5000n, "SERVICE CHARGE"],
      ["2026-12-03", -5000n, "SERVICE CHARGE"],
    ]);
    const prints = lineFingerprints(lines);
    expect(new Set(prints).size).toBe(4);
  });

  it("handles a single signed amount column and reports bad rows", () => {
    const rows = parseCsv("Date,Details,Amount\n2026-12-01,Fee,-25.00\n2026-12-02,Sale,abc\n");
    const m = guessMapping(rows)!;
    expect(m).toMatchObject({ money: "signed", amount: 2, dateFormat: "YYYY-MM-DD" });
    const { lines, problems } = readStatement(rows, m);
    expect(lines).toHaveLength(1);
    expect(lines[0]!.amountMinor).toBe(-2500n);
    expect(problems).toEqual(["Row 3: the amount isn't a number."]);
    expect(guessMapping(parseCsv("Name,Phone\nA,1"))).toBeNull();
  });
});
