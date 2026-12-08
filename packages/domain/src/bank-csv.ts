/**
 * Reading bank statement CSV files. Banks differ: some use one signed "Amount" column, most
 * Sri Lankan banks use separate Debit/Credit (Withdrawal/Deposit) columns, dates come as
 * DD/MM/YYYY, 07-Dec-2026 or 2026-12-07, and amounts as "1,250.00", "(1,250.00)" or "1,250.00 DR".
 * Pure functions; no database.
 */

/** Splits CSV text into rows of cells (quotes, "" escapes, commas/semicolons/tabs). */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, "");
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  const counts = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length] as const);
  const delimiter = counts.sort((a, b) => b[1] - a[1])[0]![0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]!;
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell.trim());
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some((c) => c !== "")) rows.push(row);
  return rows;
}

export const DATE_FORMATS = ["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD", "DD-MMM-YYYY"] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const pad = (n: number) => String(n).padStart(2, "0");
function isoOf(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1990 || y > 2100) return null;
  const iso = `${y}-${pad(m)}-${pad(d)}`;
  const check = new Date(`${iso}T00:00:00Z`);
  return check.getUTCMonth() + 1 === m ? iso : null;
}

/** "07/12/2026" (DD/MM/YYYY) → "2026-12-07"; null when it isn't a date in that format. */
export function parseBankDate(value: string, format: DateFormat): string | null {
  const v = value.trim().split(/[ T]/)[0] ?? ""; // drop a time part
  const parts = v.split(/[/.\-]/);
  if (parts.length !== 3) return null;
  const [a, b, c] = parts as [string, string, string];
  const n = (s: string) => (/^\d{1,4}$/.test(s) ? Number(s) : NaN);
  switch (format) {
    case "DD/MM/YYYY":
      return isoOf(n(c), n(b), n(a));
    case "MM/DD/YYYY":
      return isoOf(n(c), n(a), n(b));
    case "YYYY-MM-DD":
      return isoOf(n(a), n(b), n(c));
    case "DD-MMM-YYYY": {
      const m = MONTHS.indexOf(b.slice(0, 3).toLowerCase()) + 1;
      return m ? isoOf(n(c), m, n(a)) : null;
    }
  }
}

/** The format that reads every date in the column (Sri Lankan DD/MM first when both fit). */
export function guessDateFormat(values: string[]): DateFormat | null {
  const filled = values.filter((v) => v.trim());
  if (!filled.length) return null;
  for (const f of ["YYYY-MM-DD", "DD-MMM-YYYY", "DD/MM/YYYY", "MM/DD/YYYY"] as const)
    if (filled.every((v) => parseBankDate(v, f))) return f;
  return null;
}

/**
 * A money cell in minor units (cents). "1,250.50" → 125050; "(1,250.50)", "-1250.50" and
 * "1,250.50 DR" are negative; "CR" is positive; empty → null; not money → "invalid".
 */
export function parseBankAmount(value: string): bigint | null | "invalid" {
  let v = value.trim().replace(/\s+/g, " ");
  if (!v || v === "-") return null;
  let negative = false;
  if (/\bDR\.?$/i.test(v)) {
    negative = true;
    v = v.replace(/\s*DR\.?$/i, "");
  } else v = v.replace(/\s*CR\.?$/i, "");
  if (/^\(.*\)$/.test(v)) {
    negative = true;
    v = v.slice(1, -1);
  }
  v = v.replace(/^(LKR|Rs\.?|USD|\$)\s*/i, "").replace(/,/g, "");
  if (v.startsWith("-")) {
    negative = !negative;
    v = v.slice(1);
  }
  if (v.startsWith("+")) v = v.slice(1);
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(v);
  if (!m) return "invalid";
  const minor = BigInt(m[1]!) * 100n + BigInt((m[2] ?? "0").padEnd(2, "0"));
  return negative ? -minor : minor;
}

export type BankMapping = {
  /** The row holding the column names (0 = first row). */
  headerRow: number;
  date: number;
  description: number;
  /** "split": money out in `debit`, money in in `credit`; "signed": one `amount` column. */
  money: "split" | "signed";
  debit: number | null;
  credit: number | null;
  amount: number | null;
  balance: number | null;
  dateFormat: DateFormat;
};

const HINTS: Record<"date" | "description" | "debit" | "credit" | "amount" | "balance", RegExp> = {
  date: /^(txn |transaction |posting |value |trans\.? )?date$|^date$/i,
  description: /description|narration|particulars|details|remarks|transaction$|memo/i,
  debit: /debit|withdraw|paid out|^dr$|money out/i,
  credit: /credit|deposit|paid in|^cr$|money in/i,
  amount: /^amount|^txn amount|^transaction amount/i,
  balance: /balance/i,
};

/** Finds the header row and guesses which column is which. null when it can't tell. */
export function guessMapping(rows: string[][]): BankMapping | null {
  for (let h = 0; h < Math.min(rows.length, 15); h++) {
    const header = rows[h]!;
    const find = (re: RegExp, not: number[] = []) =>
      header.findIndex((c, i) => !not.includes(i) && re.test(c.trim()));
    const date = find(HINTS.date);
    if (date < 0) continue;
    const description = find(HINTS.description, [date]);
    const balance = find(HINTS.balance);
    const debit = find(HINTS.debit, [date, description, balance]);
    const credit = find(HINTS.credit, [date, description, balance, debit]);
    const amount = find(HINTS.amount, [date, description, balance]);
    const split = debit >= 0 && credit >= 0;
    if (!split && amount < 0) continue;
    const dateFormat = guessDateFormat(rows.slice(h + 1).map((r) => r[date] ?? "")) ?? "DD/MM/YYYY";
    return {
      headerRow: h,
      date,
      description: description >= 0 ? description : date === 0 ? 1 : 0,
      money: split ? "split" : "signed",
      debit: split ? debit : null,
      credit: split ? credit : null,
      amount: split ? null : amount,
      balance: balance >= 0 ? balance : null,
      dateFormat,
    };
  }
  return null;
}

export type BankLine = {
  /** Row number in the file (1 = first row), for messages. */
  row: number;
  date: string;
  description: string;
  /** Money in is positive, money out negative (minor units). */
  amountMinor: bigint;
  balanceMinor: bigint | null;
};

/**
 * Turns the rows under the header into statement lines. Rows without a date (totals, notes) are
 * skipped; rows with a date but unreadable money are reported in `problems`.
 */
export function readStatement(
  rows: string[][],
  m: BankMapping,
): { lines: BankLine[]; problems: string[] } {
  const lines: BankLine[] = [];
  const problems: string[] = [];
  rows.slice(m.headerRow + 1).forEach((r, i) => {
    const rowNo = m.headerRow + i + 2;
    const date = parseBankDate(r[m.date] ?? "", m.dateFormat);
    if (!date) return; // opening balance, totals, blank lines
    const money = (col: number | null) => (col === null ? null : parseBankAmount(r[col] ?? ""));
    const size = (v: bigint | null) => (v === null ? 0n : v < 0n ? -v : v);
    let amount: bigint | null;
    if (m.money === "split") {
      const out = money(m.debit);
      const inn = money(m.credit);
      if (out === "invalid" || inn === "invalid") {
        problems.push(`Row ${rowNo}: the amount isn't a number.`);
        return;
      }
      amount = size(inn) - size(out);
    } else {
      const v = money(m.amount);
      if (v === "invalid") {
        problems.push(`Row ${rowNo}: the amount isn't a number.`);
        return;
      }
      amount = v;
    }
    if (!amount) return; // zero lines (balance brought forward)
    const balance = money(m.balance);
    lines.push({
      row: rowNo,
      date,
      description:
        (r[m.description] ?? "").replace(/\s+/g, " ").trim().slice(0, 300) || "(no description)",
      amountMinor: amount,
      balanceMinor: balance === "invalid" ? null : balance,
    });
  });
  return { lines, problems };
}

/**
 * A line's fingerprint, to skip lines already imported from an overlapping statement. Lines that
 * look identical within one file get a running number (two bank fees on the same day).
 */
export function lineFingerprints(lines: BankLine[]): string[] {
  const seen = new Map<string, number>();
  return lines.map((l) => {
    const base = `${l.date}|${l.amountMinor}|${l.balanceMinor ?? ""}|${l.description.toLowerCase().replace(/[^a-z0-9]/g, "")}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return `${base}|${n}`;
  });
}
