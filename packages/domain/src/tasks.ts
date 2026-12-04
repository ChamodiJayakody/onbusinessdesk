/** Task choices shared by the server and the forms. */
export const TASK_STATUSES = ["todo", "in_progress", "in_review", "done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export const TASK_TAGS = ["dev", "qa"] as const;
export type TaskTag = (typeof TASK_TAGS)[number];

/** "T-12": how a task is referred to in conversation and on screen. */
export const taskKey = (n: number) => `T-${n}`;

/**
 * Reads an estimate typed by a person: "90" (minutes), "1.5h", "2h 30m", "45m", "1:30".
 * Returns minutes, or null for empty; NaN means it couldn't be read.
 */
export function parseEstimate(input: string | null | undefined): number | null {
  const v = (input ?? "").trim().toLowerCase();
  if (!v) return null;
  const clock = v.match(/^(\d+):([0-5]\d)$/);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  const hm = v.match(/^(?:(\d+(?:\.\d+)?)\s*h(?:ours?|rs?)?)?\s*(?:(\d+)\s*m(?:in(?:utes?)?)?)?$/);
  if (hm && (hm[1] || hm[2])) {
    return Math.round(Number(hm[1] ?? 0) * 60) + Number(hm[2] ?? 0);
  }
  if (/^\d+$/.test(v)) return Number(v);
  return Number.NaN;
}

/** 90 → "1h 30m", 45 → "45m", 120 → "2h". */
export function formatEstimate(minutes: number | null): string {
  if (minutes === null) return "—";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h && m) return `${h}h ${m}m`;
  return h ? `${h}h` : `${m}m`;
}
