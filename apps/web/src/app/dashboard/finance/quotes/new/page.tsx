import { invoiceFormDefaults } from "@obd/application";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LinesForm } from "@/components/finance/lines-form";
import { BackLink } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { todayIn } from "@/lib/labels";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { invoiceOptions } from "../../invoices/options";
import { saveQuoteAction } from "../actions";

const plusDays = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export default async function NewQuotePage() {
  const { actor, org, access } = await requireActiveOrg();
  if (!access.permissions["finance.invoice.create"]) notFound();
  const [options, { currency }] = await Promise.all([
    invoiceOptions(actor, org.id, access),
    invoiceFormDefaults(getDb(), actor, org.id),
  ]);
  return (
    <div className="grid w-full max-w-4xl gap-4">
      <BackLink href="/dashboard/finance/quotes" current="New quote">
        Quotes
      </BackLink>
      <Card>
        <CardHeader>
          <CardTitle>New quote</CardTitle>
          <p className="text-sm text-muted-foreground">
            It&apos;s saved as a draft. It gets its number (QUO-0001…) when you send it.
          </p>
        </CardHeader>
        <CardContent>
          {options.contacts.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Add a client first on the{" "}
              <Link href="/dashboard/clients?tab=new" className="underline">
                Clients
              </Link>{" "}
              page.
            </p>
          ) : (
            <LinesForm
              kind="quote"
              save={saveQuoteAction}
              {...options}
              currency={currency}
              defaultDate={plusDays(todayIn(), 30)}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
