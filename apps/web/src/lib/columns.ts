/** A table column that can be hidden. `key` matches the cells' data-col. */
export type ColumnDef = { key: string; label: string };

export const columnsCookie = (list: string) => `obd_cols_${list}`;

/** The task table's columns (ID and Task always show). */
export const TASK_COLUMNS: ColumnDef[] = [
  { key: "project", label: "Project" },
  { key: "status", label: "Status" },
  { key: "priority", label: "Priority" },
  { key: "tag", label: "Tag" },
  { key: "assignees", label: "Assignees" },
  { key: "reporter", label: "Reporter" },
  { key: "time", label: "Time" },
  { key: "created", label: "Created" },
  { key: "due", label: "Due" },
  { key: "timer", label: "Timer" },
];

/** The projects table's columns (Project always shows). */
export const PROJECT_COLUMNS: ColumnDef[] = [
  { key: "client", label: "Client" },
  { key: "status", label: "Status" },
  { key: "progress", label: "Progress" },
  { key: "people", label: "People" },
  { key: "start", label: "Start" },
  { key: "due", label: "Due" },
];

/** Browser only: remembers which columns this person hid in this table. */
export function rememberColumns(list: string, hidden: string[]) {
  document.cookie = `${columnsCookie(list)}=${encodeURIComponent(hidden.join(","))}; path=/; max-age=31536000; samesite=lax`;
}
