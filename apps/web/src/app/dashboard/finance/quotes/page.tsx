import { listQuotes, QUOTE_VIEWS, type QuoteView } from "@obd/application";
import Link from "next/link";
import { ColorStrip } from "@/components/projects/color-strip";
import { notFound } from "next/navigation";
import { FormError } from "@/components/form-error";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/section/empty-state";
import { ListToolbar, matches } from "@/components/section/list-toolbar";
import { SectionTabs, type SectionTab } from "@/components/section/section-tabs";
import { todayIn } from "@/lib/labels";
import { formatMoney } from "@/lib/money";
import { getDb } from "@/server/db";
import { listView } from "@/server/list-view";
import { requireActiveOrg } from "@/server/session";
import { QuoteStatusBadge } from "./status";

const LABELS: Record<QuoteView, string> = {
  all: "All",
  draft: "Drafts",
  sent: "Waiting for answer",
  accepted: "Accepted",
  declined: "Declined",
  expired: "Expired",
};

export default async function QuotesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; q?: string; view?: string; error?: string }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  if (!access.permissions["finance.invoice.read"]) notFound();
  const sp = await searchParams;
  const tab: QuoteView = (QUOTE_VIEWS as readonly string[]).includes(sp.tab ?? "")
    ? (sp.tab as QuoteView)
    : "all";
  const view = await listView(sp.view, "quotes");
  const today = todayIn();
  const list = await listQuotes(getDb(), actor, org.id, tab, today);
  const href = (t: QuoteView) =>
    t === "all" ? "/dashboard/finance/quotes" : `/dashboard/finance/quotes?tab=${t}`;
  const tabs: SectionTab[] = [
    ...QUOTE_VIEWS.map((t) => ({ key: t, label: LABELS[t], href: href(t), count: list.counts[t] })),
    ...(list.canCreate
      ? [{ key: "new", label: "New quote", href: "/dashboard/finance/quotes/new", create: true }]
      : []),
  ];
  const shown = list.quotes.filter((q) => matches(sp.q, q.number, q.contactName, q.projectName));
  const money = (v: string, c: string) => formatMoney(v, c);
  const open = (id: string) => `/dashboard/finance/quotes/${id}`;

  return (
    <div className="grid w-full gap-4">
      <PageHeader
        eyebrow="Finance & Accounting"
        title="Quotes"
        description="What you offer a client before the work. An accepted quote becomes an invoice in one click."
      />
      <SectionTabs tabs={tabs} active={tab} />
      <FormError message={sp.error} />
      <ListToolbar list="quotes" placeholder="Search by number, client or project" view={view} />
      {shown.length === 0 ? (
        <EmptyState
          title={sp.q ? "No quotes match" : "No quotes here yet"}
          text={
            !sp.q && tab === "all" ? "Send a client a quote before you start the work." : undefined
          }
          action={
            list.canCreate && !sp.q
              ? { label: "New quote", href: "/dashboard/finance/quotes/new" }
              : undefined
          }
        />
      ) : view === "cards" ? (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((q) => (
            <li key={q.id}>
              <Link
                href={open(q.id)}
                className="grid gap-2 rounded-lg border bg-card p-4 hover:border-primary/50"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-muted-foreground">
                    {q.number ?? "Draft"}
                  </span>
                  <QuoteStatusBadge status={q.status} expired={q.expired} />
                </div>
                <p className="font-bold">{q.contactName}</p>
                <p className="text-sm text-muted-foreground">{q.projectName ?? "No project"}</p>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Valid until {q.validUntil}</span>
                  <span className="font-bold tabular-nums">{money(q.total, q.currency)}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Number</th>
                <th className="px-4 py-2.5 font-semibold">Client</th>
                <th className="px-4 py-2.5 font-semibold">Project</th>
                <th className="px-4 py-2.5 font-semibold">Status</th>
                <th className="px-4 py-2.5 font-semibold">Date</th>
                <th className="px-4 py-2.5 font-semibold">Valid until</th>
                <th className="px-4 py-2.5 text-right font-semibold">Total</th>
                <th className="px-4 py-2.5 font-semibold">Invoice</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {shown.map((q) => (
                <tr key={q.id} className="hover:bg-muted/40">
                  <td className="relative px-4 py-2.5 font-mono text-xs">
                    <ColorStrip color={q.projectColor} title={q.projectName ?? undefined} />
                    <Link href={open(q.id)} className="font-semibold hover:underline">
                      {q.number ?? "Draft"}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5 font-semibold">{q.contactName}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{q.projectName ?? "—"}</td>
                  <td className="px-4 py-2.5">
                    <QuoteStatusBadge status={q.status} expired={q.expired} />
                  </td>
                  <td className="px-4 py-2.5 text-muted-foreground tabular-nums">
                    {q.issueDate ?? "—"}
                  </td>
                  <td className="px-4 py-2.5 text-muted-foreground tabular-nums">{q.validUntil}</td>
                  <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                    {money(q.total, q.currency)}
                  </td>
                  <td className="px-4 py-2.5">
                    {q.invoiceId ? (
                      <Link
                        href={`/dashboard/finance/invoices/${q.invoiceId}`}
                        className="text-primary hover:underline"
                      >
                        Open invoice
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
