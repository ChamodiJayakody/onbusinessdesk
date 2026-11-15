export const PROJECT_STATUS_LABELS: Record<string, string> = {
  active: "Active",
  on_hold: "On hold",
  completed: "Completed",
  archived: "Archived",
};
export const projectStatusLabel = (s: string) => PROJECT_STATUS_LABELS[s] ?? s;

export const fieldClass =
  "w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";
export const selectClass = `h-9 ${fieldClass}`;
