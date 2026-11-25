import { INVOICE_VIEWS, type InvoiceList, type InvoiceView } from "@obd/application";
import { ArrowDownLeft, CircleAlert, Plus, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { InvoiceStatusBadge } from "./status";

const VIEW_LABELS: Record<InvoiceView, string> = {
  all: "All",
  draft: "Drafts",
  unpaid: "Unpaid",
  overdue: "Overdue",
  paid: "Paid",
  void: "Void",
};

/** "2026-11-12" → "12 Nov" */
const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

function Stat({
  label,
  value,
  icon: Icon,
  wash,
  tile,
  danger,
}: {
  label: string;
  value: string;
  icon: LucideIcon;
  wash: string;
  tile: string;
  danger?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-3.5 rounded-[22px] border bg-gradient-to-b to-card to-[80px] p-[18px]",
        wash,
      )}
    >
      <span
        className={cn(
          "flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-card shadow-[0_2px_8px_rgb(18_23_51/0.06)]",
          tile,
        )}
      >
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="min-w-0">
        <span
          className={cn(
            "block text-xs font-semibold",
            danger ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {label}
        </span>
        <span
          className={cn(
            "block truncate text-[22px] font-extrabold tracking-tight tabular-nums",
            danger && "text-destructive",
          )}
        >
          {value}
        </span>
      </span>
    </div>
  );
}

/** The invoice list drawn from data; page.tsx fetches it. */
export function InvoiceListView({
  list,
  receivedThisMonth,
  view,
  error,
}: {
  list: InvoiceList;
  receivedThisMonth: string | null; // null when the person can't see payments
  view: InvoiceView;
  error?: string;
}) {
  const money = (v: string) => formatMoney(v, list.currency);
  const th = "px-4 py-2.5 font-semibold";
  const payments = receivedThisMonth === null ? null : { total: receivedThisMonth };

  return (
    <div className="mx-auto grid max-w-[1180px] gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold tracking-[0.08em] text-muted-foreground uppercase">
            Finance &amp; Accounting
          </p>
          <h1 className="text-[28px] font-extrabold tracking-tight">Invoices</h1>
        </div>
        {list.canCreate && (
          <Button asChild size="lg">
            <Link href="/dashboard/finance/invoices/new">
              <Plus className="size-[18px]" strokeWidth={2.4} aria-hidden />
              New invoice
            </Link>
          </Button>
        )}
      </header>
      <FormError message={error} />

      <section
        aria-label="What clients owe"
        className={cn("grid gap-5 sm:grid-cols-2", payments && "lg:grid-cols-3")}
      >
        <Stat
          label="Clients owe you"
          value={money(list.outstanding)}
          icon={Wallet}
          wash="from-[#eaf0ff]"
          tile="text-[#3d5afe]"
        />
        <Stat
          label="Overdue"
          value={money(list.overdue)}
          icon={CircleAlert}
          wash={list.overdue !== "0.00" ? "from-[#ffe9ea]" : "from-muted"}
          tile={list.overdue !== "0.00" ? "text-destructive" : "text-muted-foreground"}
          danger={list.overdue !== "0.00"}
        />
        {payments && (
          <Stat
            label="Received this month"
            value={money(payments.total)}
            icon={ArrowDownLeft}
            wash="from-[#e6f7ee]"
            tile="text-[#13703f]"
          />
        )}
      </section>

      <section className="overflow-hidden rounded-[22px] border bg-card">
        <nav aria-label="Filter invoices" className="flex flex-wrap gap-1.5 p-4">
          {INVOICE_VIEWS.map((v) => {
            const isCurrent = v === view;
            const n = list.counts[v];
            return (
              <Link
                key={v}
                href={v === "all" ? "?" : `?view=${v}`}
                aria-current={isCurrent ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition-colors",
                  isCurrent
                    ? "bg-foreground text-white"
                    : v === "overdue" && n > 0
                      ? "bg-[#fff0f0] text-destructive hover:bg-[#ffe4e5]"
                      : "bg-background text-muted-foreground hover:text-foreground",
                )}
              >
                {VIEW_LABELS[v]}
                {v !== "all" && n > 0 && (
                  <span className={isCurrent ? "opacity-70" : "opacity-80"}>{n}</span>
                )}
              </Link>
            );
          })}
        </nav>
        {list.invoices.length === 0 ? (
          <p className="px-4 pt-6 pb-10 text-center text-sm text-muted-foreground">
            {view === "all"
              ? "No invoices yet."
              : `No ${VIEW_LABELS[view].toLowerCase()} invoices.`}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#f8f9fc] text-left text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className={th}>
                    Number
                  </th>
                  <th scope="col" className={th}>
                    Client
                  </th>
                  <th scope="col" className={th}>
                    Issued
                  </th>
                  <th scope="col" className={th}>
                    Due
                  </th>
                  <th scope="col" className={th}>
                    Status
                  </th>
                  <th scope="col" className={cn(th, "text-right")}>
                    Total ({list.currency})
                  </th>
                  <th scope="col" className={cn(th, "text-right")}>
                    Owed ({list.currency})
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.invoices.map((i) => (
                  <tr key={i.id} className="border-t border-muted hover:bg-[#fafbfe]">
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <Link
                        href={`/dashboard/finance/invoices/${i.id}`}
                        className="font-bold hover:text-primary"
                      >
                        {i.number ?? "Draft"}
                      </Link>
                    </td>
                    <td className="px-4 py-3.5">
                      {i.contactName}
                      {i.projectName && (
                        <span className="block text-xs text-muted-foreground">{i.projectName}</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-muted-foreground">
                      {i.issueDate ? shortDate(i.issueDate) : "—"}
                    </td>
                    <td
                      className={cn(
                        "px-4 py-3.5 whitespace-nowrap",
                        i.overdue ? "font-semibold text-destructive" : "text-muted-foreground",
                      )}
                    >
                      {shortDate(i.dueDate)}
                    </td>
                    <td className="px-4 py-3.5">
                      <InvoiceStatusBadge status={i.status} overdue={i.overdue} />
                    </td>
                    <td
                      className={cn(
                        "px-4 py-3.5 text-right whitespace-nowrap tabular-nums",
                        i.status === "void" && "text-muted-foreground line-through",
                      )}
                    >
                      {formatMoney(i.total, "").trim()}
                    </td>
                    <td className="px-4 py-3.5 text-right font-bold whitespace-nowrap tabular-nums">
                      {i.balance === "0.00" ? "—" : formatMoney(i.balance, "").trim()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
