import {
  AppError,
  getInvoice,
  getOrganizationForMember,
  invoicePdfModel,
  renderInvoicePdf,
} from "@obd/application";
import { todayIn } from "@/lib/labels";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

/**
 * GET /dashboard/finance/invoices/<id>/pdf → the invoice as a PDF download.
 * Same access as the invoice page: anyone who can't see the invoice gets 404.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { actor, org } = await requireActiveOrg();
  const { id } = await params;
  let invoice;
  try {
    invoice = await getInvoice(getDb(), actor, org.id, id, todayIn());
  } catch (e) {
    if (e instanceof AppError) return new Response("Not found", { status: 404 });
    throw e;
  }
  // the logo is only fetched when the template shows it
  const logoPng = invoice.look.showLogo
    ? ((await getOrganizationForMember(getDb(), actor, org.id))?.branding.logoPng ?? null)
    : null;
  const pdf = await renderInvoicePdf(invoice, logoPng);
  const { fileName } = invoicePdfModel(invoice);
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
