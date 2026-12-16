import { getLeave, type LeaveRequestRow } from "@obd/application";
import {
  formatLeaveDays,
  LEAVE_STATUS_LABELS,
  LEAVE_TYPE_LABELS,
  WORK_WEEK_LABELS,
  WORK_WEEKS,
  type LeaveStatus,
} from "@obd/domain";
import {
  CalendarCheck,
  Check,
  Hourglass,
  Pencil,
  Plane,
  Settings2,
  UsersRound,
  X,
} from "lucide-react";
import Link from "next/link";
import { FormError } from "@/components/form-error";
import { TintCard } from "@/components/home/tint-card";
import { LeaveForm } from "@/components/leave/leave-form";
import { SectionTabs } from "@/components/section/section-tabs";
import { PageHeader } from "@/components/page-header";
import { Notice } from "@/components/time/time-bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectClass } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import {
  cancelLeaveAction,
  decideLeaveAction,
  leaveSettingsAction,
  requestLeaveAction,
} from "./actions";

const day = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

/** "Mon 14 Dec", "Mon 14 Dec – Fri 18 Dec", "Tue 15 Dec, morning". */
function when(r: LeaveRequestRow) {
  if (r.halfDay) return `${day(r.startDate)}, ${r.halfDay === "am" ? "morning" : "afternoon"}`;
  return r.startDate === r.endDate ? day(r.startDate) : `${day(r.startDate)} – ${day(r.endDate)}`;
}

const STATUS_STYLES: Record<LeaveStatus, string> = {
  pending: "bg-[#fff3d6] text-[#8a4b05]",
  approved: "bg-[#e3f5ec] text-[#17603f]",
  declined: "bg-[#fdecec] text-[#b42318]",
  cancelled: "bg-muted text-muted-foreground",
};

function StatusPill({ status }: { status: LeaveStatus }) {
  return (
    <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", STATUS_STYLES[status])}>
      {LEAVE_STATUS_LABELS[status]}
    </span>
  );
}

function CancelButton({ id }: { id: string }) {
  return (
    <form action={cancelLeaveAction}>
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="ghost" size="sm">
        Cancel
      </Button>
    </form>
  );
}

/** Leave: your allowance, asking for days off, who is away, and approvals for HR and managers. */
export default async function LeavePage({
  searchParams,
}: {
  searchParams: Promise<{
    year?: string;
    tab?: string;
    edit?: string;
    error?: string;
    message?: string;
  }>;
}) {
  const { actor, org } = await requireActiveOrg();
  const sp = await searchParams;
  const p = await getLeave(getDb(), actor, org.id, { year: sp.year });
  const thisYear = Number(p.today.slice(0, 4));
  const left = Object.fromEntries(p.balances.map((b) => [b.type, b.left - b.pending]));
  const tab =
    sp.tab === "ask" ? "ask" : sp.tab === "settings" && p.canManage ? "settings" : "overview";
  const yearQ = sp.year ? `year=${sp.year}` : "";

  return (
    <div className="grid w-full gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeader eyebrow="People & HR" title="Leave" />
        <nav
          aria-label="Year"
          className="flex items-center gap-1 rounded-xl border bg-muted/70 p-1"
        >
          {[thisYear - 1, thisYear, thisYear + 1].map((y) => (
            <Link
              key={y}
              href={`/dashboard/leave?year=${y}${tab === "overview" ? "" : `&tab=${tab}`}`}
              aria-current={y === p.year ? "page" : undefined}
              className={cn(
                "rounded-lg px-3 py-1 text-sm font-semibold",
                y === p.year
                  ? "border border-brand/50 bg-card shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {y}
            </Link>
          ))}
        </nav>
      </div>
      <SectionTabs
        active={tab}
        tabs={[
          {
            key: "overview",
            label: "Overview",
            href: `/dashboard/leave${yearQ ? `?${yearQ}` : ""}`,
          },
          ...(p.canManage
            ? [
                {
                  key: "settings",
                  label: "Settings",
                  href: `/dashboard/leave?tab=settings${yearQ ? `&${yearQ}` : ""}`,
                },
              ]
            : []),
          { key: "ask", label: "Ask for leave", href: "/dashboard/leave?tab=ask", create: true },
        ]}
      />
      <FormError message={sp.error} />
      <Notice message={sp.message} />

      {tab === "ask" && (
        <section className="w-full max-w-xl rounded-xl border bg-card p-5">
          <h2 className="mb-1 font-bold">Ask for leave</h2>
          <p className="mb-3 text-xs text-muted-foreground">
            {p.approver ? (
              <>{p.approver.name} approves your requests. </>
            ) : (
              <>Your requests go to whoever runs HR. </>
            )}
            Holidays we close on don&apos;t count.{" "}
            <Link
              href="/dashboard/holidays"
              className="font-semibold underline-offset-2 hover:underline"
            >
              See holidays
            </Link>
          </p>
          <LeaveForm
            action={requestLeaveAction}
            today={p.today}
            workWeek={p.workWeek}
            closedDays={p.closedDays}
            left={left}
          />
        </section>
      )}

      {tab === "settings" && (
        <section className="w-full max-w-xl rounded-xl border bg-card p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-bold">
              <Settings2 className="size-4 text-muted-foreground" aria-hidden /> Leave settings
            </h2>
            {!sp.edit && (
              <Button asChild variant="outline" size="sm">
                <Link href="/dashboard/leave?tab=settings&edit=1">
                  <Pencil className="size-3.5" aria-hidden /> Edit
                </Link>
              </Button>
            )}
          </div>
          {sp.edit ? (
            <form action={leaveSettingsAction} className="grid gap-3">
              <p className="text-xs text-muted-foreground">
                Days a year for each person. Unpaid and other leave have no limit.
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(["annual", "casual", "sick"] as const).map((t) => (
                  <div key={t} className="grid gap-1.5">
                    <Label htmlFor={`allow-${t}`} className="text-xs">
                      {LEAVE_TYPE_LABELS[t].replace(" leave", "")}
                    </Label>
                    <Input
                      id={`allow-${t}`}
                      name={t}
                      type="number"
                      min={0}
                      max={365}
                      step={0.5}
                      defaultValue={p.allowances[t]}
                    />
                  </div>
                ))}
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="work-week">Working days</Label>
                <select
                  id="work-week"
                  name="workWeek"
                  defaultValue={p.workWeek}
                  className={selectClass}
                >
                  {WORK_WEEKS.map((w) => (
                    <option key={w} value={w}>
                      {WORK_WEEK_LABELS[w]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex gap-2">
                <Button type="submit">Save settings</Button>
                <Button asChild variant="ghost">
                  <Link href="/dashboard/leave?tab=settings">Cancel</Link>
                </Button>
              </div>
            </form>
          ) : (
            <dl className="grid gap-0 text-sm">
              {(["annual", "casual", "sick"] as const).map((t) => (
                <div key={t} className="flex justify-between border-b py-2">
                  <dt className="text-muted-foreground">{LEAVE_TYPE_LABELS[t]}</dt>
                  <dd className="font-semibold tabular-nums">{p.allowances[t]} days a year</dd>
                </div>
              ))}
              <div className="flex justify-between border-b py-2">
                <dt className="text-muted-foreground">Unpaid and other leave</dt>
                <dd className="font-semibold">No limit</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-muted-foreground">Working days</dt>
                <dd className="font-semibold">{WORK_WEEK_LABELS[p.workWeek]}</dd>
              </div>
            </dl>
          )}
        </section>
      )}

      {tab === "overview" && (
        <>
          {/* my allowances */}
          <section aria-labelledby="my-leave" className="grid gap-2">
            <div>
              <h2 id="my-leave" className="font-semibold">
                Your own leave in {p.year}
              </h2>
              <p className="text-sm text-muted-foreground">
                How many days you can still take this year, out of what you get each year. These are
                your days, not the team&apos;s.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {p.balances.map((b) => {
                const usedShare = b.allowance ? Math.min(1, b.used / b.allowance) : 0;
                const pendingShare = b.allowance
                  ? Math.min(1 - usedShare, b.pending / b.allowance)
                  : 0;
                return (
                  <div key={b.type} className="grid gap-2 rounded-xl border bg-card p-4">
                    <p className="text-xs font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                      {LEAVE_TYPE_LABELS[b.type]}
                    </p>
                    <p className="text-2xl font-bold tabular-nums">
                      {formatLeaveDays(b.left)}{" "}
                      <span className="text-sm font-medium text-muted-foreground">
                        left for you
                      </span>
                    </p>
                    <p className="-mt-1 text-xs text-muted-foreground">
                      You get {formatLeaveDays(b.allowance)} a year
                    </p>
                    <div className="flex h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                      <div className="bg-brand" style={{ width: `${usedShare * 100}%` }} />
                      <div className="bg-brand/35" style={{ width: `${pendingShare * 100}%` }} />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      You&apos;ve taken {formatLeaveDays(b.used)}
                      {b.pending
                        ? ` · ${formatLeaveDays(b.pending)} asked for, waiting for an answer`
                        : ""}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          <div className="grid items-start gap-4">
            <div className="grid gap-4">
              {p.canDecide && (
                <TintCard tint="amber" icon={Hourglass} title="Waiting for your answer">
                  {p.toApprove.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No requests waiting.</p>
                  ) : (
                    <ul className="grid gap-2">
                      {p.toApprove.map((r) => (
                        <li key={r.id} className="grid gap-2 rounded-lg border bg-card p-3">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <span className="font-semibold">{r.person.name}</span>
                            <span className="text-sm text-muted-foreground">
                              {r.type ? LEAVE_TYPE_LABELS[r.type] : "Leave"} · {when(r)} ·{" "}
                              {formatLeaveDays(r.days)}
                            </span>
                          </div>
                          {r.reason && <p className="text-sm">“{r.reason}”</p>}
                          <form
                            action={decideLeaveAction}
                            className="flex flex-wrap items-center gap-2"
                          >
                            <input type="hidden" name="id" value={r.id} />
                            <Input
                              name="note"
                              placeholder="Note for them (optional)"
                              maxLength={500}
                              className="h-9 min-w-[200px] flex-1"
                            />
                            <Button type="submit" name="decision" value="approve" size="sm">
                              <Check className="size-4" aria-hidden /> Approve
                            </Button>
                            <Button
                              type="submit"
                              name="decision"
                              value="decline"
                              size="sm"
                              variant="outline"
                            >
                              <X className="size-4" aria-hidden /> Decline
                            </Button>
                          </form>
                        </li>
                      ))}
                    </ul>
                  )}
                </TintCard>
              )}

              <TintCard tint="green" icon={UsersRound} title="Who is away">
                {p.upcoming.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nobody has leave coming up.</p>
                ) : (
                  <ul className="divide-y">
                    {p.upcoming.map((r) => {
                      const now = r.startDate <= p.today;
                      return (
                        <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                          <span className="min-w-[140px] font-semibold">{r.person.name}</span>
                          <span className="flex-1 text-sm text-muted-foreground">
                            {when(r)} · {formatLeaveDays(r.days)}
                          </span>
                          {now && (
                            <span className="rounded-full bg-[#e3f5ec] px-2.5 py-0.5 text-xs font-semibold text-[#17603f]">
                              Away now
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </TintCard>

              <TintCard tint="blue" icon={CalendarCheck} title={`Your leave in ${p.year}`}>
                {p.mine.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No leave asked for yet.</p>
                ) : (
                  <ul className="divide-y">
                    {p.mine.map((r) => (
                      <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                        <span className="min-w-[120px] text-sm font-semibold">
                          {r.type ? LEAVE_TYPE_LABELS[r.type] : "Leave"}
                        </span>
                        <span className="flex-1 text-sm">
                          {when(r)} · {formatLeaveDays(r.days)}
                          {r.decisionNote && (
                            <span className="block text-xs text-muted-foreground">
                              {r.decidedBy ? `${r.decidedBy}: ` : ""}“{r.decisionNote}”
                            </span>
                          )}
                        </span>
                        <StatusPill status={r.status} />
                        {r.canCancel && <CancelButton id={r.id} />}
                      </li>
                    ))}
                  </ul>
                )}
              </TintCard>

              {p.canDecide && p.all.length > 0 && (
                <TintCard
                  tint="purple"
                  icon={Plane}
                  title={
                    p.canManage ? `Everyone's leave in ${p.year}` : `Your team's leave in ${p.year}`
                  }
                >
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b text-left text-xs text-muted-foreground">
                          <th className="py-2 pr-3 font-semibold">Person</th>
                          <th className="py-2 pr-3 font-semibold">Kind</th>
                          <th className="py-2 pr-3 font-semibold">When</th>
                          <th className="py-2 pr-3 text-right font-semibold">Days</th>
                          <th className="py-2 pr-3 font-semibold">Status</th>
                          <th className="py-2" />
                        </tr>
                      </thead>
                      <tbody>
                        {p.all.map((r) => (
                          <tr key={r.id} className="border-b last:border-0">
                            <td className="py-2 pr-3 font-medium">{r.person.name}</td>
                            <td className="py-2 pr-3">
                              {r.type ? LEAVE_TYPE_LABELS[r.type] : "Leave"}
                            </td>
                            <td className="py-2 pr-3 whitespace-nowrap">{when(r)}</td>
                            <td className="py-2 pr-3 text-right tabular-nums">{r.days}</td>
                            <td className="py-2 pr-3">
                              <StatusPill status={r.status} />
                            </td>
                            <td className="py-2 text-right">
                              {r.canCancel && r.person.userId !== actor.userId && (
                                <CancelButton id={r.id} />
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </TintCard>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
