import { AppError, getChatMessages } from "@obd/application";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

/**
 * GET ?c=<conversation>&since=<time> → what changed since then (the page asks every few seconds).
 * GET ?c=<conversation>&before=<time> → older messages.
 */
export async function GET(req: Request) {
  const { actor, org } = await requireActiveOrg();
  const url = new URL(req.url);
  try {
    const data = await getChatMessages(getDb(), actor, org.id, url.searchParams.get("c") ?? "", {
      since: url.searchParams.get("since") ?? undefined,
      before: url.searchParams.get("before") ?? undefined,
    });
    return Response.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof AppError)
      return Response.json({ error: e.message }, { status: e.code === "NOT_FOUND" ? 404 : 400 });
    throw e;
  }
}
