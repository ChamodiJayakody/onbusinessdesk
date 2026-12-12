import {
  AppError,
  getOrganizationForMember,
  getQuote,
  quotePdfModel,
  renderQuotePdf,
} from "@obd/application";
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
  // the business logo goes on the quote when one is uploaded
  const logoPng =
    (await getOrganizationForMember(getDb(), actor, org.id))?.branding.logoPng ?? null;
  const pdf = await renderQuotePdf(quote, logoPng);
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${quotePdfModel(quote).fileName}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
