/** Only allow redirects back into this app (never to another site via "//evil.com" or "https://"). */
export function safeNext(value: unknown, fallback: string): string {
  const v = typeof value === "string" ? value : "";
  return v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : fallback;
}
