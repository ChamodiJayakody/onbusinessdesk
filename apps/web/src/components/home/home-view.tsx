import type { FinanceDashboard, HomeSummary, HomeTask, UpcomingEvent } from "@obd/application";
import { formatEstimate } from "@obd/domain";
import {
  ArrowUpRight,
  CalendarDays,
  CircleAlert,
  FileText,
  FolderKanban,
  ListChecks,
  UserPlus,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { ProgressRing } from "./progress-ring";
import { TintCard } from "./tint-card";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

const TZ = "Asia/Colombo";

export function greeting(now = new Date()) {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: TZ }).format(
      now,
    ),
  );
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

/** "2026-11-25" → "Tue 25 Nov" (or "Today" / "Yesterday" / "2 days late"). */
function dueLabel(due: string, today: string) {
  const days = Math.round(
    (Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
  );
  if (days === 0) return { text: "Today", late: false };
  if (days === -1) return { text: "Yesterday", late: true };
  if (days < 0) return { text: `${-days} days late`, late: true };
  if (days === 1) return { text: "Tomorrow", late: false };
  return {
    text: new Date(`${due}T00:00:00Z`).toLocaleDateString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    }),
    late: false,
  };
}

function TaskRow({ task, today }: { task: HomeTask; today: string }) {
  const due = task.dueDate ? dueLabel(task.dueDate, today) : null;
  return (
    <li className="flex items-center gap-3 border-b border-muted py-2.5 last:border-0">
      <span
        aria-hidden
        className="size-[22px] shrink-0 rounded-full border-[1.5px] border-[#cdd2de]"
      />
      <span className="min-w-0 flex-1 text-sm">
        <span className="block truncate">{task.title}</span>
        <Link
          href={`/dashboard/projects/${task.projectId}`}
          className="block truncate text-xs text-muted-foreground hover:underline"
        >
          {task.projectName}
        </Link>
      </span>
      {due && (
        <span
          className={cn(
            "shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold",
            due.late ? "bg-[#ffe9ea] text-destructive" : "bg-muted text-muted-foreground",
          )}
        >
          {due.text}
        </span>
      )}
    </li>
  );
}

function AttentionRow({
  label,
  n,
  href,
  red,
}: {
  label: string;
  n: number;
  href: string;
  red?: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "flex min-h-9 items-center justify-between rounded-md px-3 text-sm hover:brightness-[0.98]",
        red ? "bg-[#fff0f0]" : "bg-[#fff8ee]",
      )}
    >
      <span>{label}</span>
      <strong className={red ? "text-destructive" : "text-[#9a5b00]"}>{n}</strong>
    </Link>
  );
}

function Bar({
  label,
  value,
  max,
  color,
  money,
}: {
  label: string;
  value: number;
  max: number;
  color: string;
  money: string;
}) {
  return (
    <div className="grid grid-cols-[76px_1fr_auto] items-center gap-2.5 text-[13px]">
      <span className="text-muted-foreground">{label}</span>
      <span className="h-2 rounded bg-muted">
        <span
          className="block h-2 rounded"
          style={{
            width: `${max ? Math.max((value / max) * 100, value ? 3 : 0) : 0}%`,
            background: color,
          }}
        />
      </span>
      <strong className="tabular-nums">{money}</strong>
    </div>
  );
}

export type QuickAction = "invoice" | "project" | "expense" | "client";

/** The home page drawn from data; app/dashboard/page.tsx fetches it. */
export function HomeView({
  s,
  finance,
  weekMinutes = null,
  events = null,
  actionsAllowed,
  today,
  hello,
}: {
  s: HomeSummary;
  finance: FinanceDashboard | null;
  /** Minutes I logged this week; null when I don't work on tasks. */
  weekMinutes?: number | null;
  /** My next events; null when I can't see the calendar. */
  events?: UpcomingEvent[] | null;
  actionsAllowed: QuickAction[];
  today: string;
  hello: string;
}) {
  const ALL: Record<QuickAction, { label: string; href: string; icon: LucideIcon }> = {
    invoice: { label: "New invoice", href: "/dashboard/finance/invoices/new", icon: FileText },
    project: { label: "New project", href: "/dashboard/projects?tab=new", icon: FolderKanban },
    expense: {
      label: "Add expense",
      href: "/dashboard/finance/expenses?tab=new",
      icon: ArrowUpRight,
    },
    client: { label: "Add client", href: "/dashboard/clients?tab=new", icon: UserPlus },
  };
  const actions = actionsAllowed.map((a) => ALL[a]);
  const done = s.myTasks?.doneToday ?? 0;
  const ringTotal = done + (s.myTasks?.dueNow ?? 0);
  const firstName = s.myName?.split(/\s+/)[0];
  const dateLine = new Date(`${today}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  const attention = [
    s.unassignedTasks
      ? { label: "Unassigned tasks", n: s.unassignedTasks, href: "/dashboard/tasks?tab=open" }
      : null,
    s.overdueTasks?.count
      ? {
          label: "Overdue tasks in projects",
          n: s.overdueTasks.count,
          href: "/dashboard/tasks?tab=open",
        }
      : null,
    s.projects?.dueSoon.some((p) => p.overdue)
      ? {
          label: "Projects past their due date",
          n: s.projects.dueSoon.filter((p) => p.overdue).length,
          href: "/dashboard/projects",
          red: true,
        }
      : null,
    s.projects?.dueSoon.some((p) => !p.overdue)
      ? {
          label: "Projects due in the next two weeks",
          n: s.projects.dueSoon.filter((p) => !p.overdue).length,
          href: "/dashboard/projects",
        }
      : null,
    finance?.overdueCount
      ? {
          label: "Invoices past due",
          n: finance.overdueCount,
          href: "/dashboard/finance/invoices?view=overdue",
          red: true,
        }
      : null,
  ].filter((a) => a !== null);
  const flowMax = finance
    ? Math.max(Number(finance.owed), Number(finance.moneyIn), Number(finance.moneyOut))
    : 0;

  return (
    <div className="grid max-w-[1180px] gap-4">
      {/* banner */}
      <section className="bg-brand-gradient flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg px-4 py-3 text-white">
        {s.myTasks && <ProgressRing done={done} total={ringTotal} />}
        <div className="grid gap-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-extrabold tracking-tight">
              {hello}
              {firstName ? `, ${firstName}` : ""}
            </h1>
            {s.myTasks && ringTotal > 0 && (
              <span className="rounded-md bg-white/20 px-2 py-0.5 text-xs font-semibold">
                {done} of {ringTotal} done · {ringTotal - done} left today
              </span>
            )}
            {weekMinutes !== null && (
              <Link
                href="/dashboard/time"
                className="rounded-md bg-white/20 px-2 py-0.5 text-xs font-semibold hover:bg-white/30"
              >
                {formatEstimate(weekMinutes)} logged this week
              </Link>
            )}
          </div>
          <p className="text-xs font-bold tracking-[0.08em] text-white/80 uppercase">{dateLine}</p>
        </div>
        {actions.length > 0 && (
          <nav aria-label="Quick actions" className="flex flex-wrap gap-2 lg:ml-auto">
            {actions.map((a) => (
              <Link
                key={a.label}
                href={a.href}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-white/30 bg-white/15 px-2.5 text-[13px] font-semibold hover:bg-white/25"
              >
                <a.icon className="size-3.5" aria-hidden />
                {a.label}
              </Link>
            ))}
          </nav>
        )}
      </section>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {s.myTasks && (
          <TintCard tint="blue" icon={ListChecks} title="My next tasks" href="/dashboard/tasks">
            {s.myTasks.upcoming.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                Nothing due this week.
              </p>
            ) : (
              <ul>
                {s.myTasks.upcoming.slice(0, 5).map((t) => (
                  <TaskRow key={t.id} task={t} today={today} />
                ))}
              </ul>
            )}
          </TintCard>
        )}

        {events && (
          <TintCard
            tint="teal"
            icon={CalendarDays}
            title="Coming up"
            href="/dashboard/calendar?view=agenda"
            linkLabel="Calendar"
          >
            {events.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                No events in the next two weeks.
              </p>
            ) : (
              <ul className="grid gap-1">
                {events.map((e) => (
                  <li key={e.id}>
                    <Link
                      href={`/dashboard/calendar/events/${e.id}`}
                      className="grid grid-cols-[76px_1fr] items-center gap-2.5 rounded-md px-1 py-1.5 text-[13px] hover:bg-muted/60"
                    >
                      <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                        {e.date === today
                          ? "Today"
                          : new Date(`${e.date}T00:00:00Z`).toLocaleDateString("en-GB", {
                              weekday: "short",
                              day: "numeric",
                              timeZone: "UTC",
                            })}
                        <span className="block font-normal">{e.allDay ? "All day" : e.start}</span>
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{e.title}</span>
                        {e.location && (
                          <span className="block truncate text-muted-foreground">{e.location}</span>
                        )}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </TintCard>
        )}

        <TintCard tint="amber" icon={CircleAlert} title="Needs attention">
          {attention.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              All clear. Nothing needs you right now.
            </p>
          ) : (
            <div className="grid gap-2">
              {attention.map((a) => (
                <AttentionRow key={a.label} {...a} />
              ))}
            </div>
          )}
        </TintCard>

        {finance && (
          <TintCard
            tint="green"
            icon={Wallet}
            title="Money"
            href="/dashboard/finance"
            linkLabel="Overview"
          >
            <p className="text-xs font-semibold text-muted-foreground">Clients owe you</p>
            <p className="mt-0.5 mb-3.5 text-[28px] font-extrabold tracking-tight tabular-nums">
              {formatMoney(finance.owed, finance.currency)}
            </p>
            <div className="grid gap-2.5">
              <Bar
                label="Overdue"
                value={Number(finance.overdue)}
                max={flowMax}
                color="#f07a7e"
                money={formatMoney(finance.overdue, "").trim()}
              />
              <Bar
                label="In (month)"
                value={Number(finance.moneyIn)}
                max={flowMax}
                color="#1e3a5f"
                money={formatMoney(finance.moneyIn, "").trim()}
              />
              <Bar
                label="Out (month)"
                value={Number(finance.moneyOut)}
                max={flowMax}
                color="#f28a3c"
                money={formatMoney(finance.moneyOut, "").trim()}
              />
            </div>
          </TintCard>
        )}
      </div>
    </div>
  );
}
