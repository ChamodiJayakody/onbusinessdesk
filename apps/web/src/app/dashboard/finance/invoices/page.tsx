import { INVOICE_VIEWS, listInvoices, type InvoiceView } from "@obd/application";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { todayIn } from "@/lib/labels";
import { formatMoney } from "@/lib/money";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { InvoiceStatusBadge } from "./status";

const VIEW_LABELS: Record<InvoiceView, string> = {
  all: "All",
  draft: "Drafts",
  unpaid: "Unpaid",
  overdue: "Overdue",
  paid: "Paid",
  void: "Void",
};

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; error?: string }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  if (!access.permissions["finance.invoice.read"]) notFound();
  const { view: wanted, error } = await searchParams;
  const view = (INVOICE_VIEWS as readonly string[]).includes(wanted ?? "")
    ? (wanted as InvoiceView)
    : "all";
  const list = await listInvoices(getDb(), actor, org.id, view, todayIn());

  return (
    <div className="grid max-w-5xl gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Invoices</h1>
        {list.canCreate && (
          <Button asChild>
            <Link href="/dashboard/finance/invoices/new">New invoice</Link>
          </Button>
        )}
      </div>
      <FormError message={error} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <p className="text-sm text-muted-foreground">Clients owe you</p>
            <CardTitle className="text-2xl tabular-nums">
              {formatMoney(list.outstanding, list.currency)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <p className="text-sm text-muted-foreground">Overdue</p>
            <CardTitle
              className={`text-2xl tabular-nums ${list.overdue !== "0.00" ? "text-red-700" : ""}`}
            >
              {formatMoney(list.overdue, list.currency)}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <nav className="flex flex-wrap gap-1 text-sm" aria-label="Filter invoices">
            {INVOICE_VIEWS.map((v) => (
              <Link
                key={v}
                href={v === "all" ? "?" : `?view=${v}`}
                aria-current={v === view ? "page" : undefined}
                className={`rounded-md px-3 py-1 ${v === view ? "bg-accent font-medium" : "text-muted-foreground hover:bg-accent"}`}
              >
                {VIEW_LABELS[v]}
              </Link>
            ))}
          </nav>
        </CardHeader>
        <CardContent>
          {list.invoices.length === 0 ? (
            <p className="text-sm text-muted-foreground">No invoices here yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="py-2 pr-3 font-medium">Number</th>
                    <th className="py-2 pr-3 font-medium">Client</th>
                    <th className="py-2 pr-3 font-medium">Issued</th>
                    <th className="py-2 pr-3 font-medium">Due</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 text-right font-medium">Total</th>
                    <th className="py-2 text-right font-medium">Owed</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {list.invoices.map((i) => (
                    <tr key={i.id}>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        <Link
                          href={`/dashboard/finance/invoices/${i.id}`}
                          className="font-medium hover:underline"
                        >
                          {i.number ?? "Draft"}
                        </Link>
                      </td>
                      <td className="py-2 pr-3">
                        {i.contactName}
                        {i.projectName && (
                          <span className="text-muted-foreground"> · {i.projectName}</span>
                        )}
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap tabular-nums">
                        {i.issueDate ?? "—"}
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap tabular-nums">{i.dueDate}</td>
                      <td className="py-2 pr-3">
                        <InvoiceStatusBadge status={i.status} overdue={i.overdue} />
                      </td>
                      <td className="py-2 pr-3 text-right whitespace-nowrap tabular-nums">
                        {formatMoney(i.total, i.currency)}
                      </td>
                      <td className="py-2 text-right whitespace-nowrap tabular-nums">
                        {i.balance === "0.00" ? "—" : formatMoney(i.balance, i.currency)}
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
