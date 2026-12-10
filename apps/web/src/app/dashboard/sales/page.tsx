import { getPipeline } from "@obd/application";
import { STAGE_LABELS } from "@obd/domain";
import { Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormError } from "@/components/form-error";
import { PageHeader } from "@/components/page-header";
import { PipelineBoard } from "@/components/sales/pipeline-board";
import { Notice } from "@/components/time/time-bits";
import { Button } from "@/components/ui/button";
import { selectClass } from "@/lib/labels";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

const LIST_STATUSES = [
  ["open", "Open"],
  ["won", "Won"],
  ["lost", "Lost"],
  ["all", "All"],
] as const;

/** The sales pipeline: what's coming in, as a board or a list. */
export default async function SalesPage({
  searchParams,
}: {
  searchParams: Promise<{
    view?: string;
    status?: string;
    owner?: string;
    error?: string;
    message?: string;
  }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  if (!access.permissions["crm.contact.read"]) notFound();
  const sp = await searchParams;
  const view = sp.view === "list" ? "list" : "board";
  const status = LIST_STATUSES.some(([s]) => s === sp.status) ? sp.status! : "open";
  const p = await getPipeline(getDb(), actor, org.id, {
    status: view === "board" ? "board" : status,
    owner: sp.owner,
  });
  const link = (over: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({
      view,
      status: view === "list" ? status : undefined,
      owner: sp.owner,
      ...over,
    }))
      if (v) q.set(k, v);
    return `/dashboard/sales?${q}`;
  };
  const tile = (label: string, value: string, hint?: string, tone?: string) => (
    <div className="rounded-lg border bg-card px-4 py-3">
      <p className="text-xs font-semibold text-muted-foreground">{label}</p>
      <p className={cn("text-xl font-bold tabular-nums", tone)}>{value}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
  const s = p.summary;

  return (
    <div className="grid w-full max-w-[1700px] gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeader eyebrow="Sales & CRM" title="Sales pipeline" />
        {p.canCreate && (
          <Button asChild size="sm">
            <Link href="/dashboard/sales/new">
              <Plus className="size-4" aria-hidden /> New deal
            </Link>
          </Button>
        )}
      </div>
      <FormError message={sp.error} />
      <Notice message={sp.message} />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {tile(
          "Open deals",
          formatMoney(s.openValue, p.currency),
          `${s.openCount} deal${s.openCount === 1 ? "" : "s"}`,
        )}
        {tile(
          "Likely to come in",
          formatMoney(s.weightedValue, p.currency),
          "Open deals × their stage's chance",
        )}
        {tile(
          "Won this month",
          formatMoney(s.wonThisMonth, p.currency),
          `${s.wonThisMonthCount} deal${s.wonThisMonthCount === 1 ? "" : "s"}`,
          "text-[#13703f]",
        )}
        {tile(
          "Win rate",
          s.winRate === null ? "—" : `${s.winRate}%`,
          `Last 90 days${s.followUpsDue ? ` · ${s.followUpsDue} follow-up${s.followUpsDue === 1 ? "" : "s"} due` : ""}`,
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border bg-card p-0.5 text-sm">
            {(["board", "list"] as const).map((v) => (
              <Link
                key={v}
                href={link({ view: v })}
                aria-current={view === v ? "page" : undefined}
                className={cn(
                  "rounded-md px-3 py-1 font-medium",
                  view === v
                    ? "bg-secondary text-primary"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {v === "board" ? "Board" : "List"}
              </Link>
            ))}
          </div>
          {view === "list" && (
            <div className="flex rounded-lg border bg-card p-0.5 text-sm">
              {LIST_STATUSES.map(([v, label]) => (
                <Link
                  key={v}
                  href={link({ status: v })}
                  aria-current={status === v ? "page" : undefined}
                  className={cn(
                    "rounded-md px-3 py-1 font-medium",
                    status === v
                      ? "bg-secondary text-primary"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label}
                </Link>
              ))}
            </div>
          )}
        </div>
        {p.seeAll && (
          <form className="flex items-center gap-2">
            <input type="hidden" name="view" value={view} />
            {view === "list" && <input type="hidden" name="status" value={status} />}
            <select
              name="owner"
              defaultValue={sp.owner ?? ""}
              aria-label="Whose deals"
              className={cn(selectClass, "h-8 w-48")}
            >
              <option value="">Everyone&apos;s deals</option>
              <option value="me">My deals</option>
              {p.people
                .filter((x) => x.userId !== actor.userId)
                .map((x) => (
                  <option key={x.userId} value={x.userId}>
                    {x.name}
                  </option>
                ))}
            </select>
            <Button type="submit" size="sm" variant="outline">
              Show
            </Button>
          </form>
        )}
      </div>

      {view === "board" ? (
        <PipelineBoard deals={p.deals} currency={p.currency} canCreate={p.canCreate} />
      ) : p.deals.length === 0 ? (
        <p className="rounded-lg border border-dashed bg-card p-8 text-center text-sm text-muted-foreground">
          No deals here yet.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Deal</th>
                <th className="px-4 py-2.5 font-semibold">Stage</th>
                <th className="px-4 py-2.5 text-right font-semibold">Value</th>
                <th className="px-4 py-2.5 font-semibold">Owner</th>
                <th className="px-4 py-2.5 font-semibold">Follow up</th>
                <th className="px-4 py-2.5 font-semibold">Expected close</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {p.deals.map((d) => (
                <tr key={d.id} className="hover:bg-muted/40">
                  <td className="px-4 py-2.5">
                    <Link
                      href={`/dashboard/sales/${d.id}`}
                      className="font-semibold hover:underline"
                    >
                      {d.title}
                    </Link>
                    <span className="block text-xs text-muted-foreground">
                      {d.who}
                      {d.isLead && " · lead"}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">{STAGE_LABELS[d.stage]}</td>
                  <td className="px-4 py-2.5 text-right font-semibold whitespace-nowrap tabular-nums">
                    {formatMoney(d.value, p.currency)}
                  </td>
                  <td className="px-4 py-2.5 text-muted-foreground">{d.owner?.name ?? "—"}</td>
                  <td
                    className={cn(
                      "px-4 py-2.5 whitespace-nowrap",
                      d.followUpLate && "font-semibold text-destructive",
                    )}
                  >
                    {d.followUpDate ?? "—"}
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">
                    {d.expectedCloseDate ?? "—"}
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
