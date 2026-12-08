import { SIDEBAR_STYLE_COOKIE } from "./shell-cookies";

/** Remembers the dark or light sidebar for a year (read by the dashboard layout). */
export function rememberSidebarStyle(style: "dark" | "light") {
  document.cookie = `${SIDEBAR_STYLE_COOKIE}=${style}; path=/; max-age=31536000; samesite=lax`;
}
