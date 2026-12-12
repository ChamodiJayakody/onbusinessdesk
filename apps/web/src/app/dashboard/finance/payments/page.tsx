import { listPayments, PAYMENT_METHOD_LABELS } from "@obd/application";
import Link from "next/link";
import { ColorStrip } from "@/components/projects/color-strip";
import { notFound } from "next/navigation";
import { FormError } from "@/components/form-error";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { todayIn } from "@/lib/labels";
import { formatMoney, monthLabel, monthRange, shiftMonth } from "@/lib/money";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { ReversePaymentForm } from "./reverse-form";
import { PageHeader } from "@/components/page-header";

const BASE = "/dashboard/finance/payments";

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; error?: string }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  if (!access.permissions["finance.payment.read"]) notFound();
  const { month: wanted, error } = await searchParams;
  const today = todayIn();
  const month = wanted && /^\d{4}-(0[1-9]|1[0-2])$/.test(wanted) ? wanted : today.slice(0, 7);
  const list = await listPayments(getDb(), actor, org.id, monthRange(month));
  const here = `${BASE}?month=${month}`;
  const received = list.payments.filter((p) => !p.reversed).length;

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-4">
      <PageHeader eyebrow="Finance & Accounting" title={"Payments received"} />
      <FormError message={error} />
      <p className="text-sm text-muted-foreground">
        To record a payment, open the invoice it pays from the{" "}
        <Link href="/dashboard/finance/invoices?view=unpaid" className="underline">
          unpaid invoices
        </Link>
        .
      </p>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>{monthLabel(month)}</CardTitle>
            <div className="flex gap-2 text-sm">
              <Link
                href={`${BASE}?month=${shiftMonth(month, -1)}`}
                className="rounded-full border bg-card px-3 py-1 font-semibold hover:bg-accent"
              >
                ← Previous
              </Link>
              {month !== today.slice(0, 7) && (
                <Link
                  href={BASE}
                  className="rounded-full border bg-card px-3 py-1 font-semibold hover:bg-accent"
                >
                  This month
                </Link>
              )}
              <Link
                href={`${BASE}?month=${shiftMonth(month, 1)}`}
                className="rounded-full border bg-card px-3 py-1 font-semibold hover:bg-accent"
              >
                Next →
              </Link>
            </div>
          </div>
          <CardDescription>
            Received:{" "}
            <span className="font-semibold text-foreground tabular-nums">
              {formatMoney(list.total, list.currency)}
            </span>
            {" · "}
            {received} {received === 1 ? "payment" : "payments"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {list.payments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No payments this month.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="py-2 pr-3 font-medium">Date</th>
                    <th className="py-2 pr-3 font-medium">Invoice</th>
                    <th className="py-2 pr-3 font-medium">Client</th>
                    <th className="py-2 pr-3 font-medium">Method</th>
                    <th className="py-2 pr-3 text-right font-medium">Amount</th>
                    <th className="py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {list.payments.map((p) => (
                    <tr key={p.id} className={p.reversed ? "text-muted-foreground" : ""}>
                      <td className="relative py-2 pr-3 pl-3 whitespace-nowrap tabular-nums">
                        <ColorStrip color={p.projectColor} />
                        {p.paymentDate}
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        <Link
                          href={`/dashboard/finance/invoices/${p.invoiceId}`}
                          className="hover:underline"
                        >
                          {p.invoiceNumber}
                        </Link>
                      </td>
                      <td className="py-2 pr-3">{p.contactName}</td>
                      <td className="py-2 pr-3">
                        {PAYMENT_METHOD_LABELS[p.method]}
                        {p.reference && (
                          <span className="text-muted-foreground"> · {p.reference}</span>
                        )}
                      </td>
                      <td
                        className={`py-2 pr-3 text-right whitespace-nowrap tabular-nums ${p.reversed ? "line-through" : ""}`}
                      >
                        {formatMoney(p.amount, p.currency)}
                      </td>
                      <td className="py-2 text-right">
                        {p.reversed ? (
                          <span className="text-xs">Reversed: {p.reverseReason}</span>
                        ) : (
                          list.canReverse && <ReversePaymentForm paymentId={p.id} back={here} />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
