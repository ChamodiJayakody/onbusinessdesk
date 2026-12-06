import { AppError, getEventIcs } from "@obd/application";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

/** Downloads the event as an .ics file (adds it to Google, Outlook or Apple calendars). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { actor, org } = await requireActiveOrg();
  const { id } = await params;
  try {
    const { filename, ics } = await getEventIcs(getDb(), actor, org.id, id);
    return new Response(ics, {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof AppError) return new Response("Not found", { status: 404 });
    throw e;
  }
}
