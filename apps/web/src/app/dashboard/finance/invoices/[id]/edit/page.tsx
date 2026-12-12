import { AppError, getInvoice } from "@obd/application";
import { notFound } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { todayIn } from "@/lib/labels";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { InvoiceForm } from "../../invoice-form";
import { invoiceOptions } from "../../options";
import { BackLink } from "@/components/page-header";

export default async function EditInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { actor, org, access } = await requireActiveOrg();
  const { id } = await params;
  const today = todayIn();
  const invoice = await getInvoice(getDb(), actor, org.id, id, today).catch((e) => {
    if (e instanceof AppError) notFound();
    throw e;
  });
  if (!invoice.canEdit) notFound();
  const options = await invoiceOptions(actor, org.id, access);

  return (
    <div className="mx-auto grid w-full max-w-4xl gap-4">
      <BackLink href={`/dashboard/finance/invoices/${id}`} current="Edit">
        Draft invoice
      </BackLink>
      <Card>
        <CardHeader>
          <CardTitle>Edit draft</CardTitle>
        </CardHeader>
        <CardContent>
          <InvoiceForm
            invoice={invoice}
            {...options}
            currency={invoice.currency}
            defaultDueDate={invoice.dueDate}
          />
        </CardContent>
      </Card>
    </div>
  );
}
