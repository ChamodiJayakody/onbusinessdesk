import { AppError, getQuote, quotePdfModel, renderQuotePdf } from "@obd/application";
import { todayIn } from "@/lib/labels";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

/** GET /dashboard/finance/quotes/<id>/pdf → the quote as a PDF download (same access as the page). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { actor, org } = await requireActiveOrg();
  const { id } = await params;
  let quote;
  try {
    quote = await getQuote(getDb(), actor, org.id, id, todayIn());
  } catch (e) {
    if (e instanceof AppError) return new Response("Not found", { status: 404 });
    throw e;
  }
  const pdf = await renderQuotePdf(quote);
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${quotePdfModel(quote).fileName}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
