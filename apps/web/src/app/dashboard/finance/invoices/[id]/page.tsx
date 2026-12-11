import { AppError, getInvoice, PAYMENT_METHOD_LABELS, PAYMENT_METHODS } from "@obd/application";
import { invoiceHeading } from "@obd/domain";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectClass, todayIn } from "@/lib/labels";
import { logoUrl } from "@/lib/logo-url";
import { formatMoney } from "@/lib/money";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import {
  deleteInvoiceAction,
  issueInvoiceAction,
  recordPaymentAction,
  voidInvoiceAction,
} from "../actions";
import { ReversePaymentForm } from "../../payments/reverse-form";
import { InvoiceStatusBadge } from "../status";
import { PrintButton } from "./print-button";
import { BackLink } from "@/components/page-header";

export default async function InvoicePage({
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
  const inv = await getInvoice(getDb(), actor, org.id, id, today).catch((e) => {
    if (e instanceof AppError) notFound();
    throw e;
  });
  const money = (amount: string) => formatMoney(amount, inv.currency);

  return (
    <div className="mx-auto grid w-full max-w-4xl gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <BackLink href="/dashboard/finance/invoices">Invoices</BackLink>
        <div className="flex flex-wrap gap-2">
          {inv.canEdit && (
            <Button asChild variant="outline" size="sm">
              <Link href={`/dashboard/finance/invoices/${inv.id}/edit`}>Edit draft</Link>
            </Button>
          )}
          <Button asChild variant="outline" size="sm">
            {/* a plain link: the browser downloads the file */}
            <a href={`/dashboard/finance/invoices/${inv.id}/pdf`}>
              {inv.status === "draft" ? "Preview PDF" : "Download PDF"}
            </a>
          </Button>
          {inv.status !== "draft" && <PrintButton />}
        </div>
      </div>
      <div className="print:hidden">
        <FormError message={error} />
      </div>

      {inv.status === "draft" && (inv.canIssue || inv.canEdit) && (
        <Card className="print:hidden">
          <CardContent className="flex flex-wrap items-end justify-between gap-4">
            {inv.canIssue ? (
              <form action={issueInvoiceAction} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={inv.id} />
                <div className="grid gap-1">
                  <Label htmlFor="issueDate">Issue date</Label>
                  <Input
                    id="issueDate"
                    name="issueDate"
                    type="date"
                    defaultValue={today}
                    required
                    className="w-40"
                  />
                </div>
                <Button>Issue invoice</Button>
                <p className="w-full text-xs text-muted-foreground">
                  Issuing gives the invoice its number and locks it. After that it can only be
                  voided.
                </p>
              </form>
            ) : (
              <p className="text-sm text-muted-foreground">
                A Finance Manager or the Owner issues this draft when it&apos;s ready.
              </p>
            )}
            {inv.canEdit && (
              <form action={deleteInvoiceAction}>
                <input type="hidden" name="id" value={inv.id} />
                <Button variant="ghost" size="sm" className="text-destructive">
                  Delete draft
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      )}

      {/* The invoice itself: this part is what gets printed. */}
      <Card data-paper className="print:border-0 print:shadow-none">
        <CardContent className="grid gap-8 p-8">
          <p className="-mt-4 -mb-4 text-xs text-muted-foreground print:hidden">
            Template: {inv.look.name}
          </p>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="grid gap-1">
              {inv.look.showLogo && logo && (
                // eslint-disable-next-line @next/next/no-img-element -- the business's private logo
                <img src={logo} alt="" className="mb-1 size-12 rounded-md object-cover" />
              )}
              <p className="text-lg font-semibold">{inv.seller.name || inv.business}</p>
              {inv.taxInvoice && (
                <div className="text-sm text-muted-foreground">
                  <p>TIN: {inv.seller.tin ?? "not set"}</p>
                  {inv.seller.address && <p>{inv.seller.address}</p>}
                  {inv.seller.phone && <p>Tel: {inv.seller.phone}</p>}
                </div>
              )}
            </div>
            <div className="text-right">
              <p
                className="text-2xl font-semibold tracking-tight"
                style={{ color: inv.look.accentColor ?? undefined }}
              >
                {invoiceHeading(inv.look, inv.status === "draft")}
              </p>
              {inv.number && <p className="text-lg tabular-nums">{inv.number}</p>}
              <div className="mt-1 print:hidden">
                <InvoiceStatusBadge status={inv.status} overdue={inv.overdue} />
              </div>
            </div>
          </div>

          <div className="grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <p className="text-xs text-muted-foreground uppercase">Bill to</p>
              <p className="font-medium">{inv.taxInvoice ? inv.buyer.name : inv.contactName}</p>
              {inv.taxInvoice && <p>TIN: {inv.buyer.tin ?? "not provided"}</p>}
              {inv.taxInvoice && inv.buyer.address && <p>{inv.buyer.address}</p>}
              {inv.contactEmail && <p>{inv.contactEmail}</p>}
              {!inv.taxInvoice && inv.contactPhone && <p>{inv.contactPhone}</p>}
              {inv.projectName && (
                <p className="mt-1 text-muted-foreground">Project: {inv.projectName}</p>
              )}
            </div>
            <dl className="grid grid-cols-2 gap-1 sm:justify-self-end">
              <dt className="text-muted-foreground">Invoice date</dt>
              <dd className="text-right tabular-nums">{inv.issueDate ?? "—"}</dd>
              {(inv.taxInvoice || inv.supplyDate) && (
                <>
                  <dt className="text-muted-foreground">Date of supply</dt>
                  <dd className="text-right tabular-nums">
                    {inv.supplyDate ?? inv.issueDate ?? "Invoice date"}
                  </dd>
                </>
              )}
              <dt className="text-muted-foreground">Due date</dt>
              <dd className="text-right tabular-nums">{inv.dueDate}</dd>
            </dl>
          </div>

          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr
                className="border-b"
                style={inv.look.accentColor ? { borderColor: inv.look.accentColor } : undefined}
              >
                <th className="py-2 pr-3 font-medium">Description</th>
                <th className="py-2 pr-3 text-right font-medium">Qty</th>
                <th className="py-2 pr-3 text-right font-medium">Unit price</th>
                <th className="py-2 pr-3 text-right font-medium">Tax</th>
                <th className="py-2 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {inv.lines.map((l, i) => (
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

          <dl className="ml-auto grid w-80 grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm tabular-nums">
            <dt className="text-muted-foreground">
              {inv.taxInvoice ? "Value of supply (excl. VAT)" : "Subtotal"}
            </dt>
            <dd className="text-right">{money(inv.subtotal)}</dd>
            <dt className="text-muted-foreground">{inv.taxInvoice ? "VAT" : "Tax"}</dt>
            <dd className="text-right">{money(inv.tax)}</dd>
            <dt className="border-t pt-1 font-semibold">
              {inv.taxInvoice ? "Total (incl. VAT)" : "Total"}
            </dt>
            <dd className="border-t pt-1 text-right font-semibold">{money(inv.total)}</dd>
            {inv.paid !== "0.00" && (
              <>
                <dt className="text-muted-foreground">Paid</dt>
                <dd className="text-right">{money(inv.paid)}</dd>
              </>
            )}
            {(inv.status === "issued" || inv.status === "partly_paid") && (
              <>
                <dt className="text-muted-foreground">Balance due</dt>
                <dd className="text-right">{money(inv.balance)}</dd>
              </>
            )}
          </dl>

          {(inv.taxInvoice || inv.look.showAmountInWords) && (
            <p className="text-sm font-semibold">{inv.totalInWords}</p>
          )}
          {inv.notes && (
            <p className="text-sm whitespace-pre-line text-muted-foreground">{inv.notes}</p>
          )}
          {inv.look.footer && (
            <p className="border-t pt-3 text-center text-xs text-muted-foreground">
              {inv.look.footer}
            </p>
          )}
          {inv.status === "void" && (
            <p className="rounded-md border border-destructive p-3 text-sm text-destructive">
              This invoice is void: {inv.voidReason}
            </p>
          )}
        </CardContent>
      </Card>

      {inv.canRecordPayment && (
        <Card className="print:hidden">
          <CardContent>
            <form action={recordPaymentAction} className="grid gap-3">
              <input type="hidden" name="id" value={inv.id} />
              <p className="font-medium">Record a payment</p>
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="grid gap-1">
                  <Label htmlFor="paymentDate">Date received</Label>
                  <Input
                    id="paymentDate"
                    name="paymentDate"
                    type="date"
                    defaultValue={today}
                    required
                  />
                </div>
                <div className="grid gap-1">
                  <Label htmlFor="amount">Amount ({inv.currency})</Label>
                  <Input
                    id="amount"
                    name="amount"
                    inputMode="decimal"
                    defaultValue={inv.balance}
                    required
                    pattern="[0-9,]+(\.[0-9]{1,2})?"
                    title="A positive amount with at most 2 decimals"
                  />
                </div>
                <div className="grid gap-1">
                  <Label htmlFor="method">Method</Label>
                  <select
                    id="method"
                    name="method"
                    defaultValue="bank_transfer"
                    className={selectClass}
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {PAYMENT_METHOD_LABELS[m]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-1">
                  <Label htmlFor="reference">Reference (optional)</Label>
                  <Input
                    id="reference"
                    name="reference"
                    maxLength={60}
                    placeholder="Bank ref, cheque no."
                  />
                </div>
              </div>
              <Button className="w-fit">Save payment</Button>
            </form>
          </CardContent>
        </Card>
      )}

      {inv.payments.length > 0 && (
        <Card className="print:hidden">
          <CardContent className="grid gap-2">
            <p className="font-medium">Payments</p>
            <ul className="divide-y text-sm">
              {inv.payments.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className={p.reversed ? "text-muted-foreground line-through" : ""}>
                    <span className="tabular-nums">{p.paymentDate}</span> ·{" "}
                    {PAYMENT_METHOD_LABELS[p.method]}
                    {p.reference && ` · ${p.reference}`} ·{" "}
                    <span className="tabular-nums">{money(p.amount)}</span>
                  </span>
                  {p.reversed ? (
                    <span className="text-xs text-muted-foreground">
                      Reversed: {p.reverseReason}
                    </span>
                  ) : (
                    inv.canReversePayment && (
                      <ReversePaymentForm
                        paymentId={p.id}
                        back={`/dashboard/finance/invoices/${inv.id}`}
                      />
                    )
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {inv.canVoid && (
        <Card className="print:hidden">
          <CardContent>
            <form action={voidInvoiceAction} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="id" value={inv.id} />
              <div className="grid flex-1 gap-1">
                <Label htmlFor="reason">Void this invoice</Label>
                <Input
                  id="reason"
                  name="reason"
                  placeholder="Reason, e.g. client cancelled the order"
                  required
                  minLength={3}
                  maxLength={300}
                />
              </div>
              <Button variant="destructive">Void invoice</Button>
              <p className="w-full text-xs text-muted-foreground">
                The invoice keeps its number and stays in your records, marked void. This can&apos;t
                be undone.
              </p>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
