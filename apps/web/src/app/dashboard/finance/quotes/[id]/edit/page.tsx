import { AppError, getQuote, invoiceFormDefaults } from "@obd/application";
import { notFound, redirect } from "next/navigation";
import { LinesForm } from "@/components/finance/lines-form";
import { BackLink } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { todayIn } from "@/lib/labels";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { invoiceOptions } from "../../../invoices/options";
import { saveQuoteAction } from "../../actions";

export default async function EditQuotePage({ params }: { params: Promise<{ id: string }> }) {
  const { actor, org, access } = await requireActiveOrg();
  const { id } = await params;
  const db = getDb();
  const quote = await getQuote(db, actor, org.id, id, todayIn()).catch((e) => {
    if (e instanceof AppError) notFound();
    throw e;
  });
  if (!quote.canEdit) redirect(`/dashboard/finance/quotes/${id}`);
  const [options, { currency }] = await Promise.all([
    invoiceOptions(actor, org.id, access),
    invoiceFormDefaults(db, actor, org.id),
  ]);
  return (
    <div className="grid w-full max-w-4xl gap-4">
      <BackLink href={`/dashboard/finance/quotes/${id}`} current="Edit">
        Quote
      </BackLink>
      <Card>
        <CardHeader>
          <CardTitle>Edit draft quote</CardTitle>
        </CardHeader>
        <CardContent>
          <LinesForm
            kind="quote"
            save={saveQuoteAction}
            {...options}
            currency={currency}
            defaultDate={quote.validUntil}
            record={{
              id: quote.id,
              contactId: quote.contactId,
              projectId: quote.projectId,
              date: quote.validUntil,
              notes: quote.notes,
              lines: quote.lines,
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
