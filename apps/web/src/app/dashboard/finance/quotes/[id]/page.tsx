import { AppError, getQuote } from "@obd/application";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormError } from "@/components/form-error";
import { BackLink } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { todayIn } from "@/lib/labels";
import { formatMoney } from "@/lib/money";
import { getDb } from "@/server/db";
import { logoUrl } from "@/lib/logo-url";
import { requireActiveOrg } from "@/server/session";
import { PrintButton } from "../../invoices/[id]/print-button";
import {
  convertQuoteAction,
  decideQuoteAction,
  deleteQuoteAction,
  sendQuoteAction,
} from "../actions";
import { QuoteStatusBadge } from "../status";

const plusDays = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export default async function QuotePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { actor, org } = await requireActiveOrg();
  const logo = logoUrl(org.id, org.logoVersion);
  const { id } = await params;
  const { error } = await searchParams;
  const today = todayIn();
  const q = await getQuote(getDb(), actor, org.id, id, today).catch((e) => {
    if (e instanceof AppError) notFound();
    throw e;
  });
  const money = (amount: string) => formatMoney(amount, q.currency);

  return (
    <div className="grid w-full max-w-4xl gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <BackLink href="/dashboard/finance/quotes">Quotes</BackLink>
        <div className="flex flex-wrap gap-2">
          {q.canEdit && (
            <Button asChild variant="outline" size="sm">
              <Link href={`/dashboard/finance/quotes/${q.id}/edit`}>Edit draft</Link>
            </Button>
          )}
          <Button asChild variant="outline" size="sm">
            <a href={`/dashboard/finance/quotes/${q.id}/pdf`}>
              {q.status === "draft" ? "Preview PDF" : "Download PDF"}
            </a>
          </Button>
          {q.status !== "draft" && <PrintButton />}
        </div>
      </div>
      <div className="print:hidden">
        <FormError message={error} />
      </div>

      {/* next step for this quote */}
      {(q.canSend || q.canEdit || q.canDecide || q.canInvoice || q.invoiceId) && (
        <Card className="print:hidden">
          <CardContent className="grid gap-4 pt-6">
            {q.status === "draft" && (
              <div className="flex flex-wrap items-end justify-between gap-4">
                {q.canSend ? (
                  <form action={sendQuoteAction} className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="id" value={q.id} />
                    <div className="grid gap-1">
                      <Label htmlFor="issueDate">Date</Label>
                      <Input
                        id="issueDate"
                        name="issueDate"
                        type="date"
                        defaultValue={today}
                        required
                        className="w-40"
                      />
                    </div>
                    <Button>Mark as sent</Button>
                    <p className="w-full text-xs text-muted-foreground">
                      Gives the quote its number and locks it. Download the PDF to send it to the
                      client.
                    </p>
                  </form>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    A Finance Manager or the Owner sends this draft when it&apos;s ready.
                  </p>
                )}
                {q.canEdit && (
                  <form action={deleteQuoteAction}>
                    <input type="hidden" name="id" value={q.id} />
                    <Button variant="ghost" size="sm" className="text-destructive">
                      Delete draft
                    </Button>
                  </form>
                )}
              </div>
            )}

            {q.invoiceId && (
              <p className="text-sm">
                Turned into invoice{" "}
                <Link
                  href={`/dashboard/finance/invoices/${q.invoiceId}`}
                  className="font-semibold text-primary hover:underline"
                >
                  {q.invoiceNumber === "draft" ? "(draft)" : q.invoiceNumber}
                </Link>
                .
              </p>
            )}

            {(q.canDecide || q.canInvoice) && (
              <div className="flex flex-wrap items-end gap-3">
                {q.canInvoice && (
                  <form action={convertQuoteAction} className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="id" value={q.id} />
                    <div className="grid gap-1">
                      <Label htmlFor="dueDate">Invoice due date</Label>
                      <Input
                        id="dueDate"
                        name="dueDate"
                        type="date"
                        defaultValue={plusDays(today, 30)}
                        required
                        className="w-40"
                      />
                    </div>
                    <Button>Turn into invoice</Button>
                  </form>
                )}
                {q.canDecide && q.status !== "accepted" && (
                  <form action={decideQuoteAction}>
                    <input type="hidden" name="id" value={q.id} />
                    <input type="hidden" name="decision" value="accepted" />
                    <Button variant="outline">Client accepted</Button>
                  </form>
                )}
                {q.canDecide && q.status !== "declined" && (
                  <form action={decideQuoteAction}>
                    <input type="hidden" name="id" value={q.id} />
                    <input type="hidden" name="decision" value="declined" />
                    <Button variant="outline">Client declined</Button>
                  </form>
                )}
                {q.canDecide && q.status !== "sent" && (
                  <form action={decideQuoteAction}>
                    <input type="hidden" name="id" value={q.id} />
                    <input type="hidden" name="decision" value="sent" />
                    <Button variant="ghost">Undo answer</Button>
                  </form>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* the quote itself: this part is what gets printed */}
      <Card data-paper className="print:border-0 print:shadow-none">
        <CardContent className="grid gap-8 p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="grid gap-1">
              {logo && (
                // eslint-disable-next-line @next/next/no-img-element -- the business's private logo
                <img src={logo} alt="" className="mb-1 size-12 rounded-md object-cover" />
              )}
              <p className="text-lg font-semibold">{q.business}</p>
            </div>
            <div className="text-right">
              <p className="text-2xl font-semibold tracking-tight">
                {q.status === "draft" ? "Draft quotation" : "Quotation"}
              </p>
              {q.number && <p className="text-lg tabular-nums">{q.number}</p>}
              <div className="mt-1 print:hidden">
                <QuoteStatusBadge status={q.status} expired={q.expired} />
              </div>
            </div>
          </div>
          <div className="grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <p className="text-xs text-muted-foreground uppercase">Prepared for</p>
              <p className="font-medium">{q.contactName}</p>
              {q.contactEmail && <p>{q.contactEmail}</p>}
              {q.contactPhone && <p>{q.contactPhone}</p>}
              {q.projectName && (
                <p className="mt-1 text-muted-foreground">Project: {q.projectName}</p>
              )}
            </div>
            <dl className="grid grid-cols-2 content-start gap-1 sm:justify-self-end">
              <dt className="text-muted-foreground">Date</dt>
              <dd className="text-right tabular-nums">{q.issueDate ?? "—"}</dd>
              <dt className="text-muted-foreground">Valid until</dt>
              <dd className="text-right tabular-nums">{q.validUntil}</dd>
            </dl>
          </div>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="py-2 pr-3 font-medium">Description</th>
                <th className="py-2 pr-3 text-right font-medium">Qty</th>
                <th className="py-2 pr-3 text-right font-medium">Unit price</th>
                <th className="py-2 pr-3 text-right font-medium">Tax</th>
                <th className="py-2 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {q.lines.map((l, i) => (
                <tr key={i}>
                  <td className="py-2 pr-3">{l.description}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{l.quantity}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{money(l.unitPrice)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {l.taxRate === "0" ? "—" : `${l.taxRate} %`}
                  </td>
                  <td className="py-2 text-right tabular-nums">{money(l.subtotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="ml-auto grid w-64 grid-cols-2 gap-1 text-sm tabular-nums">
            <dt className="text-muted-foreground">Subtotal</dt>
            <dd className="text-right">{money(q.subtotal)}</dd>
            <dt className="text-muted-foreground">Tax</dt>
            <dd className="text-right">{money(q.tax)}</dd>
            <dt className="font-semibold">Total</dt>
            <dd className="text-right font-semibold">{money(q.total)}</dd>
          </dl>
          {q.notes && (
            <p className="text-sm whitespace-pre-wrap text-muted-foreground">{q.notes}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
