/**
 * Leave: the kinds of leave, how many working days a request takes, and what is left of
 * each allowance. Pure functions; no database. Dates are YYYY-MM-DD.
 */
import { addDays } from "./time";

export const LEAVE_TYPES = ["annual", "casual", "sick", "unpaid", "other"] as const;
export type LeaveType = (typeof LEAVE_TYPES)[number];

export const LEAVE_TYPE_LABELS: Record<LeaveType, string> = {
  annual: "Annual leave",
  casual: "Casual leave",
  sick: "Sick leave",
  unpaid: "Unpaid leave",
  other: "Other leave",
};

/** Kinds with a yearly allowance. Unpaid and other leave have no limit. */
export const LIMITED_LEAVE_TYPES = ["annual", "casual", "sick"] as const;
export type LimitedLeaveType = (typeof LIMITED_LEAVE_TYPES)[number];
export type LeaveAllowances = Record<LimitedLeaveType, number>;

/** Days a year until the business sets its own (14 annual and 7 casual, as in the Shop and Office Act). */
export const DEFAULT_LEAVE_ALLOWANCES: LeaveAllowances = { annual: 14, casual: 7, sick: 7 };

export const LEAVE_STATUSES = ["pending", "approved", "declined", "cancelled"] as const;
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];

export const LEAVE_STATUS_LABELS: Record<LeaveStatus, string> = {
  pending: "Waiting",
  approved: "Approved",
  declined: "Declined",
  cancelled: "Cancelled",
};

/** Which days are working days. Many businesses here work a half day on Saturday. */
export const WORK_WEEKS = ["mon_fri", "mon_sat_half", "mon_sat"] as const;
export type WorkWeek = (typeof WORK_WEEKS)[number];

export const WORK_WEEK_LABELS: Record<WorkWeek, string> = {
  mon_fri: "Monday to Friday",
  mon_sat_half: "Monday to Friday, and Saturday morning",
  mon_sat: "Monday to Saturday",
};

/** Half-day leave: the morning or the afternoon. */
export const HALF_DAYS = ["am", "pm"] as const;
export type HalfDay = (typeof HALF_DAYS)[number];

export const isLeaveType = (v: string): v is LeaveType =>
  (LEAVE_TYPES as readonly string[]).includes(v);
export const isLimitedLeaveType = (v: string): v is LimitedLeaveType =>
  (LIMITED_LEAVE_TYPES as readonly string[]).includes(v);
export const isWorkWeek = (v: string): v is WorkWeek =>
  (WORK_WEEKS as readonly string[]).includes(v);

/** 0 for a day off, 1 for a working day, 0.5 for a Saturday morning. */
export function workingWeight(iso: string, week: WorkWeek): number {
  const day = new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  if (day === 0) return 0;
  if (day === 6) return week === "mon_sat" ? 1 : week === "mon_sat_half" ? 0.5 : 0;
  return 1;
}

/** Every day from `from` to `to`, both included. */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Days the business is closed (its public holidays), which leave doesn't use up. */
export type ClosedDays = ReadonlySet<string>;
const NO_CLOSED_DAYS: ClosedDays = new Set();

/** 0 on a weekend day or a holiday, else the working-day weight. */
export const dayWeight = (iso: string, week: WorkWeek, closed: ClosedDays = NO_CLOSED_DAYS) =>
  closed.has(iso) ? 0 : workingWeight(iso, week);

/**
 * How many working days a request uses: half a day, or the working days in the range. Holidays the
 * business closes on don't count.
 */
export function leaveDays(
  r: { startDate: string; endDate: string; halfDay?: HalfDay | null },
  week: WorkWeek,
  closed: ClosedDays = NO_CLOSED_DAYS,
): number {
  if (r.halfDay) return Math.min(dayWeight(r.startDate, week, closed), 0.5);
  return daysBetween(r.startDate, r.endDate).reduce((s, d) => s + dayWeight(d, week, closed), 0);
}

export const MAX_LEAVE_SPAN_DAYS = 90;

/** A reason the dates can't be used, or null when they're fine. */
export function leaveDatesProblem(
  r: { startDate: string; endDate: string; halfDay?: HalfDay | null },
  week: WorkWeek,
  closed: ClosedDays = NO_CLOSED_DAYS,
): string | null {
  if (r.endDate < r.startDate) return "The last day can't be before the first day.";
  if (r.halfDay && r.endDate !== r.startDate)
    return "A half day must start and end on the same day.";
  if (daysBetween(r.startDate, r.endDate).length > MAX_LEAVE_SPAN_DAYS)
    return `Ask for at most ${MAX_LEAVE_SPAN_DAYS} days at a time.`;
  if (leaveDays(r, week, closed) === 0)
    return closed.size && leaveDays(r, week) > 0
      ? "Those days are holidays, so you don't need leave."
      : "Those days are not working days.";
  return null;
}

/** Two date ranges share at least one day. */
export const rangesOverlap = (
  a: { startDate: string; endDate: string },
  b: { startDate: string; endDate: string },
) => a.startDate <= b.endDate && b.startDate <= a.endDate;

/** "1 day", "2.5 days", "½ day". */
export function formatLeaveDays(n: number): string {
  if (n === 0.5) return "½ day";
  const s = Number.isInteger(n) ? String(n) : n.toFixed(1);
  return `${s} day${n === 1 ? "" : "s"}`;
}

/** Reads stored allowances, falling back to the defaults for anything missing or odd. */
export function readAllowances(raw: unknown): LeaveAllowances {
  const out = { ...DEFAULT_LEAVE_ALLOWANCES };
  if (raw && typeof raw === "object")
    for (const t of LIMITED_LEAVE_TYPES) {
      const v = (raw as Record<string, unknown>)[t];
      if (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 365) out[t] = v;
    }
  return out;
}
