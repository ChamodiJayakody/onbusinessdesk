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

export default async function EntriesPage({
  params,
  searchParams,
}: {
  params: Promise<{ kind: string }>;
  searchParams: Promise<{ month?: string; error?: string }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  const k = kindFromSegment((await params).kind);
  if (!access.permissions[`finance.${k.kind}.read`]) notFound();
  const { error, month: wanted } = await searchParams;
  const today = todayIn();
  const month = wanted && /^\d{4}-(0[1-9]|1[0-2])$/.test(wanted) ? wanted : today.slice(0, 7);

  const list = await listEntries(getDb(), actor, org.id, k.kind, monthRange(month));
  const canCreate = Boolean(access.permissions[`finance.${k.kind}.create`]);
  const options = canCreate ? await entryOptions(actor, org.id, access, k.kind) : null;
  const base = `/dashboard/finance/${k.segment}`;

  return (
    <div className="mx-auto grid w-full max-w-4xl gap-6">
      <PageHeader eyebrow="Finance & Accounting" title={k.title} />
      <FormError message={error} />

      {options && (
        <Card>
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
                <Button type="submit" className="w-fit">
                  Save {k.one}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>{monthLabel(month)}</CardTitle>
            <div className="flex gap-2 text-sm">
              <Link
                href={`${base}?month=${shiftMonth(month, -1)}`}
                className="rounded-full border bg-card px-3 py-1 font-semibold hover:bg-accent"
              >
                ← Previous
              </Link>
              {month !== today.slice(0, 7) && (
                <Link
                  href={base}
                  className="rounded-full border bg-card px-3 py-1 font-semibold hover:bg-accent"
                >
                  This month
                </Link>
              )}
              <Link
                href={`${base}?month=${shiftMonth(month, 1)}`}
                className="rounded-full border bg-card px-3 py-1 font-semibold hover:bg-accent"
              >
                Next →
              </Link>
            </div>
          </div>
          <CardDescription>
            Total:{" "}
            <span className="font-semibold text-foreground tabular-nums">
              {formatMoney(list.total, list.currency)}
            </span>
            {" · "}
            {list.entries.length} {list.entries.length === 1 ? "record" : "records"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {list.entries.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing recorded this month.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="py-2 pr-3 font-medium">Date</th>
                    <th className="py-2 pr-3 font-medium">Description</th>
                    <th className="py-2 pr-3 font-medium">Category</th>
                    <th className="py-2 pr-3 font-medium">Project / contact</th>
                    <th className="py-2 pr-3 text-right font-medium">Amount</th>
                    <th className="py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {list.entries.map((e) => (
                    <tr key={e.id}>
                      <td className="py-2 pr-3 whitespace-nowrap tabular-nums">{e.entryDate}</td>
                      <td className="py-2 pr-3">
                        {e.description}
                        {e.reference && (
                          <span className="text-muted-foreground"> · #{e.reference}</span>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-muted-foreground">{e.categoryName ?? "—"}</td>
                      <td className="py-2 pr-3 text-muted-foreground">
                        {[e.projectName, e.contactName].filter(Boolean).join(" · ") || "—"}
                      </td>
                      <td className="py-2 pr-3 text-right whitespace-nowrap tabular-nums">
                        {formatMoney(e.amount, e.currency)}
                      </td>
                      <td className="py-2 text-right">
                        {e.canUpdate && (
                          <Link
                            href={`${base}/${e.id}`}
                            className="text-muted-foreground hover:underline"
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
        </CardContent>
      </Card>
    </div>
  );
}
