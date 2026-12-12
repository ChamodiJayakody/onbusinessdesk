/** How lists are shown: as a table or as cards. Each list remembers its own choice in a cookie. */
export type ListView = "table" | "cards";

/** The lists that have a table / cards switch, and how each opens until the person picks. */
export const LIST_DEFAULTS = {
  tasks: "table",
  "project-tasks": "table",
  projects: "cards",
  clients: "cards",
  quotes: "cards",
  items: "cards",
  members: "cards",
  money: "cards",
} as const satisfies Record<string, ListView>;
export type ListKey = keyof typeof LIST_DEFAULTS;

export const viewCookie = (list: ListKey) => `obd_view_${list}`;

export function pickView(
  param: string | undefined,
  cookie: string | undefined,
  list: ListKey,
): ListView {
  const v = param ?? cookie;
  return v === "cards" || v === "table" ? v : LIST_DEFAULTS[list];
}

/** Browser only: remembers the choice for this list (read by the server on the next page). */
export function rememberView(list: ListKey, view: ListView) {
  document.cookie = `${viewCookie(list)}=${view}; path=/; max-age=31536000; samesite=lax`;
}
