/**
 * Time tracking rules: how long a timer ran, which week a day belongs to, and what time is worth.
 * Pure functions; no database.
 */

/** Longest single entry: one day. A timer left running longer is cut at this. */
export const MAX_ENTRY_MINUTES = 24 * 60;

/** Whole minutes between start and end, at least 1, at most a day. */
export function elapsedMinutes(startedAt: Date, endedAt: Date): number {
  const ms = endedAt.getTime() - startedAt.getTime();
  return Math.min(MAX_ENTRY_MINUTES, Math.max(1, Math.round(ms / 60000)));
}

/** A YYYY-MM-DD date as a UTC midnight Date (dates here have no time zone of their own). */
const asUtc = (iso: string) => new Date(`${iso}T00:00:00Z`);
const isoOf = (d: Date) => d.toISOString().slice(0, 10);

export const isIsoDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && isoOf(asUtc(v)) === v;

/** Adds days to a YYYY-MM-DD date. */
export function addDays(iso: string, days: number): string {
  const d = asUtc(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return isoOf(d);
}

/** The Monday of the week a day is in (weeks run Monday to Sunday). */
export function weekStart(iso: string): string {
  const day = asUtc(iso).getUTCDay(); // 0 Sunday … 6 Saturday
  return addDays(iso, day === 0 ? -6 : 1 - day);
}

/** The seven days of a week, Monday first. */
export const weekDays = (monday: string) => Array.from({ length: 7 }, (_, i) => addDays(monday, i));

/** A day's date in a time zone, e.g. today in Colombo. */
export const dateIn = (when: Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone }).format(when);

/**
 * What some minutes are worth at an hourly rate, in minor units (cents), rounded to the nearest
 * cent. 90 minutes at 4,500.00 an hour → 6,750.00.
 */
export function timeValueMinor(minutes: number, hourlyRateMinor: bigint): bigint {
  return (BigInt(minutes) * hourlyRateMinor + 30n) / 60n;
}

/**
 * Hours as an invoice quantity in hundredths (the invoice line format): 90 minutes → 150 (1.50 h).
 * Rounded to the nearest hundredth of an hour.
 */
export const hoursHundredths = (minutes: number) => Math.round((minutes * 100) / 60);

/** "1h 05m"-style clock for a running timer: 3725 seconds → "1:02:05". */
export function clock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${h}:${pad(m)}:${pad(sec)}`;
}
