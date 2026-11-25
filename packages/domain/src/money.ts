export type CurrencyCode = string; // ISO 4217, e.g. "LKR"

export class MoneyError extends Error {}

/** Money stored as integer minor units (cents). Never use floats for money. */
export class Money {
  private constructor(
    readonly minor: bigint,
    readonly currency: CurrencyCode,
  ) {}

  static of(minor: bigint, currency: CurrencyCode): Money {
    if (!/^[A-Z]{3}$/.test(currency)) throw new MoneyError(`Invalid currency: ${currency}`);
    return new Money(minor, currency);
  }

  static zero(currency: CurrencyCode): Money {
    return Money.of(0n, currency);
  }

  /** Parse a decimal string like "1250.50" (max 2 decimals). */
  static parse(amount: string, currency: CurrencyCode): Money {
    const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(amount.trim());
    if (!m) throw new MoneyError(`Invalid amount: ${amount}`);
    const [, sign, whole, frac = ""] = m;
    const minor = BigInt(whole!) * 100n + BigInt(frac.padEnd(2, "0"));
    return Money.of(sign === "-" ? -minor : minor, currency);
  }

  plus(other: Money): Money {
    this.assertSame(other);
    return Money.of(this.minor + other.minor, this.currency);
  }

  minus(other: Money): Money {
    this.assertSame(other);
    return Money.of(this.minor - other.minor, this.currency);
  }

  isZero(): boolean {
    return this.minor === 0n;
  }

  isNegative(): boolean {
    return this.minor < 0n;
  }

  gt(other: Money): boolean {
    this.assertSame(other);
    return this.minor > other.minor;
  }

  equals(other: Money): boolean {
    return this.currency === other.currency && this.minor === other.minor;
  }

  /** "1250.50" — formatting for display happens in the UI layer. */
  toDecimalString(): string {
    const neg = this.minor < 0n;
    const abs = neg ? -this.minor : this.minor;
    const whole = abs / 100n;
    const frac = (abs % 100n).toString().padStart(2, "0");
    return `${neg ? "-" : ""}${whole}.${frac}`;
  }

  private assertSame(other: Money): void {
    if (other.currency !== this.currency) {
      throw new MoneyError(`Currency mismatch: ${this.currency} vs ${other.currency}`);
    }
  }
}

/**
 * "1250.5" + "LKR" → "LKR 1,250.50"; "-75.2" → "-LKR 75.20". Works on the decimal string,
 * never a float, so large amounts print exactly. Used by the web pages and the invoice PDF.
 */
export function formatMoney(amount: string, currency: string): string {
  const negative = amount.startsWith("-");
  const [whole = "0", fraction = "00"] = (negative ? amount.slice(1) : amount).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${currency} ${grouped}.${fraction.padEnd(2, "0")}`;
}
