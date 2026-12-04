export const PROJECT_STATUS_LABELS: Record<string, string> = {
  active: "Active",
  on_hold: "On hold",
  completed: "Completed",
  archived: "Archived",
};
export const projectStatusLabel = (s: string) => PROJECT_STATUS_LABELS[s] ?? s;

export const fieldClass =
  "w-full rounded-xl border border-input bg-card px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";
export const selectClass = `h-10 ${fieldClass}`;

export const TASK_STATUS_LABELS: Record<string, string> = {
  todo: "To do",
  in_progress: "In progress",
  in_review: "In review",
  done: "Done",
};
export const TASK_PRIORITY_LABELS: Record<string, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  urgent: "Urgent",
};
export const TASK_TAG_LABELS: Record<string, string> = { dev: "Dev", qa: "QA" };
export const taskStatusLabel = (s: string) => TASK_STATUS_LABELS[s] ?? s;

/** Today's date (YYYY-MM-DD) in the business's timezone. All pilot businesses use Asia/Colombo. */
export const todayIn = (timeZone = "Asia/Colombo") =>
  new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());

export const isOverdue = (dueDate: string | null, status: string, today = todayIn()) =>
  Boolean(dueDate) && status !== "done" && dueDate! < today;
