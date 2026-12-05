import { listEntries } from "@obd/application";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { todayIn } from "@/lib/labels";
import { formatMoney, monthLabel, monthRange, shiftMonth } from "@/lib/money";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { createEntryAction } from "../actions";
import { EntryFields } from "../entry-fields";
import { kindFromSegment } from "../kinds";
import { entryOptions } from "../options";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/section/empty-state";
import { ListToolbar, matches } from "@/components/section/list-toolbar";
import { SectionTabs } from "@/components/section/section-tabs";
import { listView } from "@/server/list-view";

export default async function EntriesPage({
  params,
  searchParams,
}: {
  params: Promise<{ kind: string }>;
  searchParams: Promise<{
    month?: string;
    error?: string;
    tab?: string;
    q?: string;
    view?: string;
  }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  const k = kindFromSegment((await params).kind);
  if (!access.permissions[`finance.${k.kind}.read`]) notFound();
  const { error, month: wanted, tab: wantedTab, q, view: viewParam } = await searchParams;
  const today = todayIn();
  const month = wanted && /^\d{4}-(0[1-9]|1[0-2])$/.test(wanted) ? wanted : today.slice(0, 7);

  const list = await listEntries(getDb(), actor, org.id, k.kind, monthRange(month));
  const canCreate = Boolean(access.permissions[`finance.${k.kind}.create`]);
  const creating = wantedTab === "new" && canCreate;
  const options = creating ? await entryOptions(actor, org.id, access, k.kind) : null;
  const base = `/dashboard/finance/${k.segment}`;
  const view = await listView(viewParam);
  const shown = list.entries.filter((e) =>
    matches(q, e.description, e.reference, e.categoryName, e.projectName, e.contactName),
  );
  const monthHref = (m: string | null) => (m ? `${base}?month=${m}` : base);

  return (
    <div className="grid w-full gap-4">
      <PageHeader eyebrow="Finance & Accounting" title={k.title} />
      <SectionTabs
        active={creating ? "new" : "list"}
        tabs={[
          { key: "list", label: "Records", href: base, count: list.entries.length },
          ...(canCreate
            ? [{ key: "new", label: `Record ${k.one}`, href: `${base}?tab=new`, create: true }]
            : []),
        ]}
      />
      <FormError message={error} />

      {creating && options ? (
        <Card className="max-w-3xl">
          <CardHeader>
            <CardTitle>Record {k.one}</CardTitle>
            {options.projectRequired && (
              <CardDescription>You can record costs on projects you&apos;re on.</CardDescription>
            )}
          </CardHeader>
          <CardContent>
            {options.projectRequired && options.projects.length === 0 ? (
              <p className="text-sm text-muted-foreground">You&apos;re not on any project yet.</p>
            ) : (
              <form action={createEntryAction} className="grid gap-4">
                <input type="hidden" name="segment" value={k.segment} />
                <input type="hidden" name="month" value={month} />
                <EntryFields
                  today={today}
                  currency={list.currency}
                  contactLabel={k.contactLabel}
                  {...options}
                />
                <div className="flex gap-2">
                  <Button type="submit">Save {k.one}</Button>
                  <Button asChild variant="outline">
                    <Link href={base}>Cancel</Link>
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      ) : (
        <>
          <ListToolbar
            q={q}
            placeholder="Search description, category or contact"
            view={view}
            keep={{ month: wanted }}
          >
            <div className="flex items-center gap-1 text-sm">
              <Link
                href={monthHref(shiftMonth(month, -1))}
                aria-label="Previous month"
                className="rounded-md border bg-card px-2.5 py-1.5 font-semibold hover:bg-accent"
              >
                ←
              </Link>
              <span className="min-w-[120px] px-2 text-center font-semibold">
                {monthLabel(month)}
              </span>
              <Link
                href={monthHref(shiftMonth(month, 1))}
                aria-label="Next month"
                className="rounded-md border bg-card px-2.5 py-1.5 font-semibold hover:bg-accent"
              >
                →
              </Link>
              {access.permissions["finance.category.manage"] && (
                <Link
                  href="/dashboard/finance/categories"
                  className="px-2 font-semibold text-muted-foreground hover:text-foreground hover:underline"
                >
                  Categories
                </Link>
              )}
              {month !== today.slice(0, 7) && (
                <Link href={base} className="px-2 font-semibold text-primary hover:underline">
                  This month
                </Link>
              )}
            </div>
          </ListToolbar>
          <p className="text-sm text-muted-foreground">
            Total for {monthLabel(month)}:{" "}
            <span className="font-semibold text-foreground tabular-nums">
              {formatMoney(list.total, list.currency)}
            </span>
          </p>

          {shown.length === 0 ? (
            <EmptyState
              title={q ? "Nothing matches your search" : "Nothing recorded this month"}
              action={
                canCreate && !q ? { label: `Record ${k.one}`, href: `${base}?tab=new` } : undefined
              }
            />
          ) : view === "cards" ? (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {shown.map((e) => (
                <li key={e.id} className="grid gap-2 rounded-lg border bg-card p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-bold">{e.description}</p>
                    <p className="font-bold whitespace-nowrap tabular-nums">
                      {formatMoney(e.amount, e.currency)}
                    </p>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {e.entryDate} · {e.categoryName ?? "No category"}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {[e.projectName, e.contactName].filter(Boolean).join(" · ") || "—"}
                    {e.reference && ` · #${e.reference}`}
                  </p>
                  {e.canUpdate && (
                    <Link
                      href={`${base}/${e.id}`}
                      className="text-sm font-semibold text-primary hover:underline"
                    >
                      Edit
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <div className="overflow-x-auto rounded-lg border bg-card">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Date</th>
                    <th className="px-4 py-2.5 font-semibold">Description</th>
                    <th className="px-4 py-2.5 font-semibold">Category</th>
                    <th className="px-4 py-2.5 font-semibold">Project / contact</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Amount</th>
                    <th className="px-4 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {shown.map((e) => (
                    <tr key={e.id} className="hover:bg-muted/40">
                      <td className="px-4 py-2.5 whitespace-nowrap tabular-nums">{e.entryDate}</td>
                      <td className="px-4 py-2.5">
                        {e.description}
                        {e.reference && (
                          <span className="text-muted-foreground"> · #{e.reference}</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">{e.categoryName ?? "—"}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {[e.projectName, e.contactName].filter(Boolean).join(" · ") || "—"}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap tabular-nums">
                        {formatMoney(e.amount, e.currency)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {e.canUpdate && (
                          <Link
                            href={`${base}/${e.id}`}
                            className="font-semibold text-primary hover:underline"
                          >
                            Edit
                          </Link>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
