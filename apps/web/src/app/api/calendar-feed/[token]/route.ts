import { calendarFeedFor } from "@obd/application";
import { getDb } from "@/server/db";

/**
 * A person's private calendar link, read by Google Calendar, Apple or Outlook (no sign-in: the
 * link itself is the key). Unknown or old links get a plain 404.
 */
export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const base = new URL(req.url).origin;
  const feed = await calendarFeedFor(getDb(), token.replace(/\.ics$/, ""), base);
  if (!feed) return new Response("Not found", { status: 404 });
  return new Response(feed.ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="onbusinessdesk.ics"',
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
    },
  });
}
