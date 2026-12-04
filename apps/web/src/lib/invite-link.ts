import { siteUrl } from "./env";

/**
 * The join page accepts the whole invitation link or just the token part of it.
 * Anything else is passed on as-is and the server says it's not valid.
 */
export function tokenFromInput(input: string): string {
  const v = input.trim();
  try {
    const t = new URL(v).searchParams.get("token");
    if (t) return t;
  } catch {
    // not a full URL: fall through
  }
  const m = v.match(/token=([^&\s]+)/);
  if (m?.[1]) return decodeURIComponent(m[1]);
  return v;
}

/** The full link an invited person opens. */
export function inviteLink(token: string): string {
  return `${siteUrl()}/invite?token=${encodeURIComponent(token)}`;
}
