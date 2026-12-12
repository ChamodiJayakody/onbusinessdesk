/**
 * Cookie names shared by the dashboard layout (server) and the app shell (client).
 * Kept in a plain module: a constant imported from a "use client" file reaches
 * server code as a client reference, not as the string.
 */
export const SIDEBAR_COOKIE = "obd_sidebar";
export const SIDEBAR_STYLE_COOKIE = "obd_sidebar_style";
export const THEME_COOKIE = "obd_theme";
