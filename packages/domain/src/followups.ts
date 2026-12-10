/** Follow-ups (Sales & CRM): the kinds, and where one stands against today. Dates are YYYY-MM-DD. */

export const FOLLOW_UP_KINDS = ["call", "meeting", "email", "visit", "other"] as const;
export type FollowUpKind = (typeof FOLLOW_UP_KINDS)[number];

export const FOLLOW_UP_KIND_LABELS: Record<FollowUpKind, string> = {
  call: "Call",
  meeting: "Meeting",
  email: "Email",
  visit: "Visit",
  other: "Other",
};

export const isFollowUpKind = (v: string): v is FollowUpKind =>
  (FOLLOW_UP_KINDS as readonly string[]).includes(v);

export type FollowUpState = "done" | "overdue" | "today" | "upcoming";

/** Done, late (due before today), due today, or later. */
export function followUpState(dueDate: string, today: string, done: boolean): FollowUpState {
  if (done) return "done";
  if (dueDate < today) return "overdue";
  return dueDate === today ? "today" : "upcoming";
}
