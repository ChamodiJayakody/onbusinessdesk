/**
 * Sri Lanka VAT tax invoices (IRD Gazette 2481/22 and Circular SEC/2026/E/03; the start date was
 * moved from 1 July to 1 October 2026).
 * Pure rules: TIN and series checks, the YYMMM_QQQQ_XXXXX serial number, and amounts in words.
 */

/** Standard VAT rate in Sri Lanka, as a percentage. */
export const SL_VAT_RATE = 18;

const TIN = /^[0-9]{9}$/;
const SERIES = /^[A-Z0-9]{1,15}$/;
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** "123 456 789" or "123-456-789" → "123456789". Spaces and dashes people type are dropped. */
export const cleanTin = (input: string) => input.replace(/[\s-]/g, "");
export const isTin = (value: unknown): value is string =>
  typeof value === "string" && TIN.test(value);
export const isSeriesCode = (value: unknown): value is string =>
  typeof value === "string" && SERIES.test(value);

/**
 * The tax invoice serial number: YY (year), MMM (month, capitals), QQQQ (the business's series code,
 * 1-15 letters or digits), XXXXX (running number, digits only, with leading zeros).
 * "2026-10-15", "MAIN", 1 → "26OCT_MAIN_00001". No spaces, at most 40 characters.
 */
export function taxInvoiceNumber(issueDate: string, seriesCode: string, n: number): string {
  if (!isSeriesCode(seriesCode)) throw new Error("Invalid series code");
  if (!Number.isInteger(n) || n < 1) throw new Error("Invalid running number");
  const [y, m] = issueDate.split("-");
  const serial = `${y!.slice(2)}${MONTHS[Number(m) - 1]}_${seriesCode}_${String(n).padStart(5, "0")}`;
  if (serial.length > 40) throw new Error("Serial number is too long");
  return serial;
}

// ---------- amount in words ----------

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function under1000(n: number): string {
  const parts: string[] = [];
  if (n >= 100) parts.push(`${ONES[Math.floor(n / 100)]} Hundred`);
  const rest = n % 100;
  if (rest > 0 && rest < 20) parts.push(ONES[rest]!);
  else if (rest >= 20)
    parts.push(TENS[Math.floor(rest / 10)]! + (rest % 10 ? ` ${ONES[rest % 10]}` : ""));
  return parts.join(" ");
}

/** 1234567 → "One Million Two Hundred Thirty Four Thousand Five Hundred Sixty Seven". */
export function numberInWords(n: bigint): string {
  if (n === 0n) return "Zero";
  const scales = ["", "Thousand", "Million", "Billion", "Trillion"];
  const groups: string[] = [];
  let rest = n;
  let i = 0;
  while (rest > 0n) {
    const chunk = Number(rest % 1000n);
    if (chunk) groups.unshift(`${under1000(chunk)}${scales[i] ? ` ${scales[i]}` : ""}`);
    rest /= 1000n;
    i++;
  }
  return groups.join(" ");
}

/** 531050n (minor units) → "Sri Lanka Rupees Five Thousand Three Hundred Ten and Cents Fifty Only". */
export function amountInWords(minor: bigint, currency = "LKR"): string {
  const major = minor / 100n;
  const cents = minor % 100n;
  const name = currency === "LKR" ? "Sri Lanka Rupees" : currency;
  return `${name} ${numberInWords(major)}${cents ? ` and Cents ${numberInWords(cents)}` : ""} Only`;
}
