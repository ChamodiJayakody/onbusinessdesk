import { getFinanceDashboard } from "@obd/application";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { todayIn } from "@/lib/labels";
import { formatMoney, monthLabel, shiftMonth } from "@/lib/money";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { FlowChart } from "./flow-chart";
import { PageHeader } from "@/components/page-header";

const BASE = "/dashboard/finance";

export default async function FinanceOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  if (!access.permissions["finance.dashboard.read"]) notFound();
  const { month: wanted } = await searchParams;
  const today = todayIn();
  const month = wanted && /^\d{4}-(0[1-9]|1[0-2])$/.test(wanted) ? wanted : today.slice(0, 7);
  const d = await getFinanceDashboard(getDb(), actor, org.id, { month, today });
  const money = (v: string) => formatMoney(v, d.currency);
  const negative = d.net.startsWith("-");
  const maxCategory = Math.max(...d.expensesByCategory.map((c) => Number(c.total)), 1);

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageHeader eyebrow="Finance & Accounting" title={"Finance overview"} />
        <div className="flex items-center gap-2 text-sm">
          <Link
            href={`${BASE}?month=${shiftMonth(month, -1)}`}
            className="rounded-full border bg-card px-3 py-1 font-semibold hover:bg-accent"
          >
            ←
          </Link>
          <span className="min-w-32 text-center font-medium">{monthLabel(month)}</span>
          <Link
            href={`${BASE}?month=${shiftMonth(month, 1)}`}
            className="rounded-full border bg-card px-3 py-1 font-semibold hover:bg-accent"
          >
            →
          </Link>
          {month !== today.slice(0, 7) && (
            <Link
              href={BASE}
              className="rounded-full border bg-card px-3 py-1 font-semibold hover:bg-accent"
            >
              This month
            </Link>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader>
            <CardDescription>Money in</CardDescription>
            <CardTitle className="text-2xl tabular-nums">{money(d.moneyIn)}</CardTitle>
            <p className="text-xs text-muted-foreground">
              Invoices {money(d.paymentsIn)} · Other {money(d.otherIncome)}
            </p>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Money out</CardDescription>
            <CardTitle className="text-2xl tabular-nums">{money(d.moneyOut)}</CardTitle>
            <p className="text-xs text-muted-foreground">Expenses recorded</p>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>{negative ? "Loss" : "Net"}</CardDescription>
            <CardTitle className={`text-2xl tabular-nums ${negative ? "text-red-700" : ""}`}>
              {money(d.net)}
            </CardTitle>
            <p className="text-xs text-muted-foreground">Money in minus money out</p>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Clients owe you (today)</CardDescription>
            <CardTitle className="text-2xl tabular-nums">{money(d.owed)}</CardTitle>
            <p className={`text-xs ${d.overdueCount ? "text-red-700" : "text-muted-foreground"}`}>
              {d.overdueCount
                ? `${money(d.overdue)} overdue on ${d.overdueCount} ${d.overdueCount === 1 ? "invoice" : "invoices"}`
                : "Nothing overdue"}
            </p>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Last 6 months</CardTitle>
        </CardHeader>
        <CardContent>
          <FlowChart trend={d.trend} currency={d.currency} />
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Overdue invoices</CardTitle>
            <CardDescription>The most overdue first</CardDescription>
          </CardHeader>
          <CardContent>
            {d.overdueInvoices.length === 0 ? (
              <p className="text-sm text-muted-foreground">No overdue invoices.</p>
            ) : (
              <ul className="divide-y text-sm">
                {d.overdueInvoices.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-2 py-2">
                    <span>
                      <Link
                        href={`/dashboard/finance/invoices/${i.id}`}
                        className="font-medium hover:underline"
                      >
                        {i.number}
                      </Link>{" "}
                      · {i.contactName}
                      <span className="block text-xs text-red-700">
                        {i.daysOverdue} {i.daysOverdue === 1 ? "day" : "days"} overdue (due{" "}
                        {i.dueDate})
                      </span>
                    </span>
                    <span className="tabular-nums">{money(i.balance)}</span>
                  </li>
                ))}
              </ul>
            )}
            {d.overdueCount > d.overdueInvoices.length && (
              <Link
                href="/dashboard/finance/invoices?view=overdue"
                className="mt-2 block text-sm hover:underline"
              >
                See all {d.overdueCount} overdue invoices →
              </Link>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Expenses by category</CardTitle>
            <CardDescription>{monthLabel(month)}</CardDescription>
          </CardHeader>
          <CardContent>
            {d.expensesByCategory.length === 0 ? (
              <p className="text-sm text-muted-foreground">No expenses this month.</p>
            ) : (
              <ul className="grid gap-2 text-sm">
                {d.expensesByCategory.map((c) => (
                  <li key={c.name} className="grid gap-1">
                    <div className="flex justify-between gap-2">
                      <span>{c.name}</span>
                      <span className="tabular-nums">{money(c.total)}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-muted" aria-hidden>
                      <div
                        className="h-full rounded-full bg-[#257de0] dark:bg-[#338ced]"
                        style={{ width: `${(Number(c.total) / maxCategory) * 100}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Profit by project</CardTitle>
          <CardDescription>
            All time. In = invoice payments and income linked to the project; out = its expenses.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {d.projects.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No money is linked to a project yet. Pick a project when you record income, expenses
              or invoices.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="py-2 pr-3 font-medium">Project</th>
                    <th className="py-2 pr-3 text-right font-medium">In</th>
                    <th className="py-2 pr-3 text-right font-medium">Out</th>
                    <th className="py-2 text-right font-medium">Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {d.projects.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2 pr-3">
                        <Link href={`/dashboard/projects/${p.id}`} className="hover:underline">
                          {p.name}
                        </Link>
                        {p.archived && <span className="text-muted-foreground"> (archived)</span>}
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums">{money(p.moneyIn)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{money(p.moneyOut)}</td>
                      <td
                        className={`py-2 text-right font-medium tabular-nums ${p.profit.startsWith("-") ? "text-red-700" : ""}`}
                      >
                        {money(p.profit)}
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
