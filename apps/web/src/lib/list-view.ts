/** How lists are shown: as a table (the default) or as cards. Remembered in one cookie. */
export type ListView = "table" | "cards";
export const VIEW_COOKIE = "obd_view";

export function pickView(param: string | undefined, cookie: string | undefined): ListView {
  const v = param ?? cookie;
  return v === "cards" ? "cards" : "table";
}

/** Browser only: remembers the choice for every list (read by the server on the next page). */
export function rememberView(view: ListView) {
  document.cookie = `${VIEW_COOKIE}=${view}; path=/; max-age=31536000; samesite=lax`;
}
