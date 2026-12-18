import { INVOICE_VIEWS, type InvoiceList, type InvoiceView } from "@obd/application";
import { ArrowDownLeft, CircleAlert, Plus, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { SectionTabs } from "@/components/section/section-tabs";
import { ColorStrip } from "@/components/projects/color-strip";
import { FormError } from "@/components/form-error";
import { PageHeader } from "@/components/page-header";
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
  tile,
  danger,
}: {
  label: string;
  value: string;
  icon: LucideIcon;
  tile: string;
  danger?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 rounded-lg border bg-card p-4">
      <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-md", tile)}>
        <Icon className="size-[18px]" aria-hidden />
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
        <span className={cn("figures block truncate text-[26px]", danger && "text-destructive")}>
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
    <div className="grid w-full gap-4">
      <PageHeader
        eyebrow="Finance & Accounting"
        title="Invoices"
        actions={
          list.canCreate && (
            <Button asChild size="lg">
              <Link href="/dashboard/finance/invoices/new">
                <Plus className="size-[18px]" strokeWidth={2.4} aria-hidden />
                New invoice
              </Link>
            </Button>
          )
        }
      />
      <FormError message={error} />

      <section
        aria-label="What clients owe"
        className={cn("grid gap-4 sm:grid-cols-2", payments && "lg:grid-cols-3")}
      >
        <Stat
          label="Clients owe you"
          value={money(list.outstanding)}
          icon={Wallet}
          tile="text-[#1e3a5f]"
        />
        <Stat
          label="Overdue"
          value={money(list.overdue)}
          icon={CircleAlert}
          tile={list.overdue !== "0.00" ? "text-destructive" : "text-muted-foreground"}
          danger={list.overdue !== "0.00"}
        />
        {payments && (
          <Stat
            label="Received this month"
            value={money(payments.total)}
            icon={ArrowDownLeft}
            tile="text-[#13703f]"
          />
        )}
      </section>

      <section className="overflow-hidden rounded-lg border bg-card">
        <div className="p-3">
          <SectionTabs
            active={view}
            tabs={INVOICE_VIEWS.map((v) => ({
              key: v,
              label: VIEW_LABELS[v],
              href: v === "all" ? "?" : `?view=${v}`,
              count: v === "all" ? undefined : list.counts[v],
            }))}
          />
        </div>
        {list.invoices.length === 0 ? (
          <p className="px-4 pt-6 pb-10 text-center text-sm text-muted-foreground">
            {view === "all"
              ? "No invoices yet."
              : `No ${VIEW_LABELS[view].toLowerCase()} invoices.`}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#f8f9fc] text-left text-xs text-muted-foreground dark:bg-white/5">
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
                  <tr
                    key={i.id}
                    className="border-t border-muted hover:bg-[#fafbfe] dark:hover:bg-white/5"
                  >
                    <td className="relative px-4 py-3.5 whitespace-nowrap">
                      <ColorStrip color={i.projectColor} title={i.projectName ?? undefined} />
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
