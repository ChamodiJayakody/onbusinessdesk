import { invoiceFormDefaults } from "@obd/application";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { todayIn } from "@/lib/labels";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { InvoiceForm } from "../invoice-form";
import { invoiceOptions } from "../options";
import { BackLink } from "@/components/page-header";

/** "2026-11-18" + 30 days, in calendar days. */
const plusDays = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export default async function NewInvoicePage() {
  const { actor, org, access } = await requireActiveOrg();
  if (!access.permissions["finance.invoice.create"]) notFound();
  const [options, { currency }] = await Promise.all([
    invoiceOptions(actor, org.id, access),
    invoiceFormDefaults(getDb(), actor, org.id),
  ]);

  return (
    <div className="mx-auto grid w-full max-w-4xl gap-4">
      <BackLink href="/dashboard/finance/invoices" current="New invoice">
        Invoices
      </BackLink>
      <Card>
        <CardHeader>
          <CardTitle>New invoice</CardTitle>
          <p className="text-sm text-muted-foreground">
            It&apos;s saved as a draft. The invoice number is given when you issue it.
          </p>
        </CardHeader>
        <CardContent>
          {options.contacts.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Add a client first on the{" "}
              <Link href="/dashboard/clients" className="underline">
                Clients
              </Link>{" "}
              page.
            </p>
          ) : options.projectRequired && options.projects.length === 0 ? (
            <p className="text-sm text-muted-foreground">You&apos;re not on any project yet.</p>
          ) : (
            <InvoiceForm
              {...options}
              currency={currency}
              defaultDueDate={plusDays(todayIn(), 30)}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
