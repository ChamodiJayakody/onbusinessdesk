/**
 * Invoice arithmetic. Pure functions on whole numbers (bigint), so every total is exact.
 *  - quantity is kept in hundredths: "1.5" → 150n
 *  - tax rate is kept in basis points: "18" → 1800 (18.00 %)
 *  - money is kept in minor units (cents)
 * Rounding: half up, once per line, for the line amount and for the line tax.
 */

export class InvoiceMathError extends Error {}

const MAX_QUANTITY = 1_000_000n * 100n;

function parseDecimal2(raw: string): bigint | null {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(raw.replace(/,/g, "").trim());
  if (!m) return null;
  return BigInt(m[1]!) * 100n + BigInt((m[2] ?? "").padEnd(2, "0"));
}

/** "2", "1.5", "0.25" → hundredths. Must be more than 0 and at most 1,000,000. */
export function parseQuantity(raw: string): bigint {
  const q = parseDecimal2(raw);
  if (q === null || q <= 0n || q > MAX_QUANTITY) {
    throw new InvoiceMathError("Quantity must be more than 0, with at most 2 decimals.");
  }
  return q;
}

/** "18", "2.5", "0" or "" → basis points. Between 0 and 100 %. */
export function parseTaxRate(raw: string): number {
  if (raw.trim() === "") return 0;
  const r = parseDecimal2(raw.replace(/%$/, ""));
  if (r === null || r > 10_000n) {
    throw new InvoiceMathError("Tax rate must be between 0 and 100 %, with at most 2 decimals.");
  }
  return Number(r);
}

/** "12,500.50" → cents. Zero is allowed (a free item); negatives are not (no discounts). */
export function parseUnitPrice(raw: string): bigint {
  const p = parseDecimal2(raw);
  if (p === null)
    throw new InvoiceMathError("Unit price must be 0 or more, with at most 2 decimals.");
  return p;
}

const divideHalfUp = (n: bigint, d: bigint) => (n + d / 2n) / d;

export type LineAmounts = { subtotal: bigint; tax: bigint; total: bigint };

export function lineAmounts(
  quantityHundredths: bigint,
  unitPriceMinor: bigint,
  taxRateBp: number,
): LineAmounts {
  const subtotal = divideHalfUp(quantityHundredths * unitPriceMinor, 100n);
  const tax = divideHalfUp(subtotal * BigInt(taxRateBp), 10_000n);
  return { subtotal, tax, total: subtotal + tax };
}

export function invoiceTotals(lines: LineAmounts[]): LineAmounts {
  return lines.reduce(
    (sum, l) => ({
      subtotal: sum.subtotal + l.subtotal,
      tax: sum.tax + l.tax,
      total: sum.total + l.total,
    }),
    { subtotal: 0n, tax: 0n, total: 0n },
  );
}

/** 150n → "1.5", 200n → "2" */
export function formatQuantity(hundredths: bigint): string {
  const whole = hundredths / 100n;
  const frac = (hundredths % 100n).toString().padStart(2, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
}

/** 1800 → "18", 250 → "2.5" */
export const formatTaxRate = (bp: number) => formatQuantity(BigInt(bp));

/** 7 → "INV-0007". Numbers keep growing past 9999 ("INV-10000"). */
export const invoiceNumber = (n: number) => `INV-${String(n).padStart(4, "0")}`;

export const INVOICE_STATUSES = ["draft", "issued", "partly_paid", "paid", "void"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

/** Issued (or partly paid) and past its due date. Dates are "YYYY-MM-DD" strings, compared as text. */
export const isInvoiceOverdue = (status: InvoiceStatus, dueDate: string, today: string) =>
  (status === "issued" || status === "partly_paid") && dueDate < today;

/**
 * The status an issued invoice has after its payments: nothing paid → issued,
 * some paid → partly_paid, all paid → paid. Paying more than the total is never allowed.
 */
export function statusAfterPayments(totalMinor: bigint, paidMinor: bigint): InvoiceStatus {
  if (paidMinor < 0n || paidMinor > totalMinor) {
    throw new InvoiceMathError("Payments can't be negative or more than the invoice total.");
  }
  if (paidMinor === 0n) return "issued";
  return paidMinor === totalMinor ? "paid" : "partly_paid";
}

export const PAYMENT_METHODS = [
  "bank_transfer",
  "cash",
  "card",
  "cheque",
  "online",
  "other",
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  bank_transfer: "Bank transfer",
  cash: "Cash",
  card: "Card",
  cheque: "Cheque",
  online: "Online payment",
  other: "Other",
};

/** 7 → "QUO-0007". */
export const quoteNumber = (n: number) => `QUO-${String(n).padStart(4, "0")}`;

export const QUOTE_STATUSES = ["draft", "sent", "accepted", "declined"] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

/** A sent quote the client hasn't answered, past its "valid until" date. Dates are "YYYY-MM-DD". */
export const isQuoteExpired = (status: QuoteStatus, validUntil: string, today: string) =>
  status === "sent" && validUntil < today;
