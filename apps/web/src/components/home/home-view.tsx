import type { DayEvent, FinanceDashboard, HomeSummary, HomeTask } from "@obd/application";
import { formatEstimate, type RoleKey } from "@obd/domain";
import {
  ArrowRight,
  CalendarClock,
  CalendarHeart,
  CircleAlert,
  Hourglass,
  ListChecks,
  Sparkles,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { setTaskStatusAction } from "@/app/dashboard/projects/task-actions";
import { initials } from "@/lib/initials";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { DayTimeline } from "./day-timeline";
import { NewMenu } from "./new-menu";
import { ProgressRing } from "./progress-ring";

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

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export type QuickAction = "invoice" | "project" | "expense" | "client";

const NEW_ITEMS: Record<QuickAction, { label: string; href: string }> = {
  invoice: { label: "Invoice", href: "/dashboard/finance/invoices/new" },
  project: { label: "Project", href: "/dashboard/projects?tab=new" },
  expense: { label: "Expense", href: "/dashboard/finance/expenses?tab=new" },
  client: { label: "Client", href: "/dashboard/clients?tab=new" },
};

/** A plain white card with a small title row. */
function Panel({
  title,
  icon: Icon,
  href,
  linkLabel = "View all",
  aside,
  className,
  children,
}: {
  title: string;
  icon: LucideIcon;
  href?: string;
  linkLabel?: string;
  aside?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("grid content-start gap-4 rounded-2xl border bg-card p-5", className)}>
      <div className="flex items-center gap-2">
        <Icon className="size-4 text-muted-foreground" aria-hidden />
        <h2 className="text-sm font-bold">{title}</h2>
        <span className="ml-auto flex items-center gap-3">
          {aside}
          {href && (
            <Link
              href={href}
              className="text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              {linkLabel} →
            </Link>
          )}
        </span>
      </div>
      {children}
    </section>
  );
}

/** One big number. Zero fades back; red is kept for things that are late. */
function Tile({
  label,
  value,
  sub,
  href,
  red,
  zero,
}: {
  label: string;
  value: string;
  sub?: string | null;
  href: string;
  red?: boolean;
  zero?: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "group grid content-between gap-3 rounded-2xl border bg-card p-4 transition hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgb(0_0_0/0.06)]",
        zero && "opacity-55 hover:opacity-100",
        red && !zero && "border-[#f3c4c6] bg-[#fff7f7]",
      )}
    >
      <span className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
        {label}
        <ArrowRight className="size-3.5 opacity-0 transition group-hover:opacity-100" aria-hidden />
      </span>
      <span>
        <span
          className={cn(
            "block font-extrabold tracking-tight tabular-nums",
            value.length > 6 ? "text-2xl" : "text-4xl",
            red && !zero && "text-[#c4272d]",
          )}
        >
          {value}
        </span>
        {sub && (
          <span
            className={cn(
              "mt-0.5 block text-xs",
              red && !zero ? "text-[#c4272d]" : "text-muted-foreground",
            )}
          >
            {sub}
          </span>
        )}
      </span>
    </Link>
  );
}

function TaskRow({ task, today }: { task: HomeTask; today: string }) {
  const due = task.dueDate ? dueLabel(task.dueDate, today) : null;
  return (
    <li className="flex items-center gap-3 py-2.5">
      <form action={setTaskStatusAction}>
        <input type="hidden" name="taskId" value={task.id} />
        <input type="hidden" name="status" value="done" />
        <input type="hidden" name="back" value="/dashboard" />
        <button
          type="submit"
          aria-label={`Mark "${task.title}" done`}
          title="Mark done"
          className="group flex size-[22px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-[#cdd2de] transition hover:border-[#1d7a52] hover:bg-[#e7f6ef]"
        >
          <svg
            viewBox="0 0 12 12"
            className="size-3 text-[#1d7a52] opacity-0 transition group-hover:opacity-100"
            aria-hidden
          >
            <path d="M2.5 6.2 5 8.5l4.5-5" fill="none" stroke="currentColor" strokeWidth="1.8" />
          </svg>
        </button>
      </form>
      <Link href={`/dashboard/tasks/${task.id}`} className="min-w-0 flex-1 text-sm">
        <span className="block truncate font-medium hover:underline">{task.title}</span>
        <span className="block truncate text-xs text-muted-foreground">{task.projectName}</span>
      </Link>
      {due && (
        <span
          className={cn(
            "shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold",
            due.late ? "bg-[#ffe9ea] text-[#c4272d]" : "bg-muted text-muted-foreground",
          )}
        >
          {due.text}
        </span>
      )}
    </li>
  );
}

/**
 * What each role needs first. The day's timeline takes a full row; the other cards share a row.
 * Owners and Admins start with the day; finance starts with the money; everyone else with
 * their own tasks.
 */
function layoutFor(role: RoleKey | undefined): {
  dayFirst: boolean;
  cards: ("tasks" | "money")[];
} {
  if (role === "finance_manager") return { dayFirst: false, cards: ["money", "tasks"] };
  if (role === "owner" || role === "admin") return { dayFirst: true, cards: ["tasks", "money"] };
  return { dayFirst: false, cards: ["tasks", "money"] };
}

/**
 * Home, drawn from data (app/dashboard/page.tsx fetches it). One headline: the most urgent thing.
 * Four numbers to scan. Then the day, my next tasks and the money, ordered by role.
 */
export function HomeView({
  s,
  finance,
  weekMinutes = null,
  day = null,
  leave = null,
  followUps = null,
  onboarding = 0,
  roleKey,
  actionsAllowed,
  today,
  hello,
}: {
  s: HomeSummary;
  finance: FinanceDashboard | null;
  /** Minutes I logged this week; null when I don't work on tasks. */
  weekMinutes?: number | null;
  /** Today's events and the time now; null when I can't see the calendar. */
  day?: { day: string; now: string; events: DayEvent[] } | null;
  /** Who is off today, leave requests waiting (null for people who don't approve), next holiday. */
  leave?: {
    offToday: { userId: string; name: string }[];
    toApprove: number | null;
    holiday?: { name: string; date: string; inDays: number } | null;
  } | null;
  /** Your own onboarding steps still to do. */
  onboarding?: number;
  /** My follow-ups due today or late; null when I can't see clients. */
  followUps?: { due: number; overdue: number } | null;
  roleKey?: RoleKey;
  actionsAllowed: QuickAction[];
  today: string;
  hello: string;
}) {
  const firstName = s.myName?.split(/\s+/)[0];
  const dateLine = new Date(`${today}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  const my = s.myTasks;
  const dueToday = my ? Math.max(0, my.dueNow - my.overdue) : 0;
  const overdueTasks = s.overdueTasks ? s.overdueTasks.count : (my?.overdue ?? 0);
  const lateProjects = s.projects?.dueSoon.filter((p) => p.overdue).length ?? 0;
  const toApprove = leave?.toApprove ?? 0;
  const unassigned = s.unassignedTasks ?? 0;
  const followDue = followUps?.due ?? 0;
  const followLate = followUps?.overdue ?? 0;
  const nowTime = day?.now ?? "00:00";
  const nextMeeting = day?.events.find((e) => !e.allDay && e.start && e.start >= nowTime);

  // ---- 1. the headline: the single most urgent thing ----
  type Headline = { text: string; action?: { label: string; href: string }; red?: boolean };
  const headline: Headline =
    finance && finance.overdueCount > 0
      ? {
          text: `${plural(finance.overdueCount, "invoice is", "invoices are")} overdue — ${formatMoney(finance.overdue, finance.currency)} to chase.`,
          action: { label: "See them", href: "/dashboard/finance/invoices?view=overdue" },
          red: true,
        }
      : my && my.overdue > 0
        ? {
            text: `You have ${plural(my.overdue, "overdue task")}.`,
            action: { label: "Open tasks", href: "/dashboard/tasks" },
            red: true,
          }
        : followLate > 0
          ? {
              text: `${plural(followLate, "follow-up is", "follow-ups are")} late.`,
              action: { label: "Open follow-ups", href: "/dashboard/follow-ups" },
              red: true,
            }
          : toApprove > 0
            ? {
                text: `${plural(toApprove, "leave request is", "leave requests are")} waiting for your answer.`,
                action: { label: "Review", href: "/dashboard/leave" },
              }
            : unassigned > 0
              ? {
                  text: `${plural(unassigned, "task has", "tasks have")} no one working on ${unassigned === 1 ? "it" : "them"}.`,
                  action: { label: "Assign", href: "/dashboard/tasks?tab=open" },
                }
              : onboarding > 0
                ? {
                    text: `Welcome! ${plural(onboarding, "onboarding step")} for you to finish.`,
                    action: { label: "Open checklist", href: "/dashboard/onboarding" },
                  }
                : followDue > 0
                  ? {
                      text: `${plural(followDue, "follow-up")} to do today.`,
                      action: { label: "Open follow-ups", href: "/dashboard/follow-ups" },
                    }
                  : dueToday > 0
                    ? {
                        text: `${plural(dueToday, "task")} due today.`,
                        action: { label: "Open tasks", href: "/dashboard/tasks" },
                      }
                    : nextMeeting
                      ? {
                          text: `Next up at ${nextMeeting.start}: ${nextMeeting.title}.`,
                          action: {
                            label: "Open",
                            href: `/dashboard/calendar/events/${nextMeeting.id}`,
                          },
                        }
                      : { text: "All clear today. Nothing needs you right now." };
  const allClear = !headline.action;

  // ---- 2. four numbers ----
  const tiles = [
    my && {
      key: "due",
      label: "Due today",
      value: String(dueToday),
      sub: my.doneToday ? `${my.doneToday} done so far` : null,
      href: "/dashboard/tasks",
      zero: dueToday === 0,
    },
    (my || s.overdueTasks) && {
      key: "late",
      label: "Overdue",
      value: String(overdueTasks + lateProjects),
      sub:
        overdueTasks + lateProjects === 0
          ? null
          : [
              overdueTasks ? plural(overdueTasks, "task") : null,
              lateProjects ? plural(lateProjects, "project") : null,
            ]
              .filter(Boolean)
              .join(" · "),
      href: "/dashboard/tasks?tab=open",
      red: true,
      zero: overdueTasks === 0 && lateProjects === 0,
    },
    (leave?.toApprove != null || s.unassignedTasks != null || followUps) && {
      key: "waiting",
      label: "Waiting on you",
      value: String(toApprove + unassigned + followDue),
      sub:
        [
          followDue ? plural(followDue, "follow-up") : null,
          toApprove ? plural(toApprove, "leave request") : null,
          unassigned ? `${unassigned} unassigned` : null,
        ]
          .filter(Boolean)
          .join(" · ") || null,
      href: followDue
        ? "/dashboard/follow-ups"
        : toApprove
          ? "/dashboard/leave"
          : "/dashboard/tasks?tab=open",
      red: followLate > 0,
      zero: toApprove + unassigned + followDue === 0,
    },
    finance && {
      key: "collect",
      label: "To collect",
      value: formatMoney(finance.owed, finance.currency),
      sub:
        Number(finance.overdue) > 0 ? `${formatMoney(finance.overdue, "").trim()} overdue` : null,
      href:
        finance.overdueCount > 0
          ? "/dashboard/finance/invoices?view=overdue"
          : "/dashboard/finance",
      red: finance.overdueCount > 0,
      zero: Number(finance.owed) === 0,
    },
  ].filter((t) => Boolean(t)) as {
    key: string;
    label: string;
    value: string;
    sub: string | null;
    href: string;
    red?: boolean;
    zero?: boolean;
  }[];

  // ---- 3, 4 and the money, in the role's order ----
  const done = my?.doneToday ?? 0;
  const ringTotal = done + (my?.dueNow ?? 0);
  const flowMax = finance
    ? Math.max(Number(finance.owed), Number(finance.moneyIn), Number(finance.moneyOut))
    : 0;
  const dayPanel = day ? (
    <Panel
      title="Today"
      icon={CalendarClock}
      href="/dashboard/calendar?view=agenda"
      linkLabel="This week"
    >
      <DayTimeline events={day.events} now={day.now} tasksDue={dueToday} />
    </Panel>
  ) : null;
  const cards: Record<"tasks" | "money", React.ReactNode> = {
    tasks: my ? (
      <Panel
        title="My next tasks"
        icon={ListChecks}
        href="/dashboard/tasks"
        aside={
          ringTotal > 0 ? (
            <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <ProgressRing done={done} total={ringTotal} />
              {done} of {ringTotal} done today
            </span>
          ) : null
        }
      >
        {my.upcoming.length === 0 ? (
          <p className="py-3 text-sm text-muted-foreground">Nothing due this week.</p>
        ) : (
          <ul className="divide-y">
            {my.upcoming.slice(0, 3).map((t) => (
              <TaskRow key={t.id} task={t} today={today} />
            ))}
          </ul>
        )}
        {weekMinutes !== null && (
          <Link href="/dashboard/time" className="text-xs text-muted-foreground hover:underline">
            {formatEstimate(weekMinutes)} logged this week
          </Link>
        )}
      </Panel>
    ) : null,
    money: finance ? (
      <Panel title="Money" icon={Wallet} href="/dashboard/finance" linkLabel="Overview">
        <div>
          <p className="text-xs text-muted-foreground">Clients owe you</p>
          <p className="text-3xl font-extrabold tracking-tight tabular-nums">
            {formatMoney(finance.owed, finance.currency)}
          </p>
        </div>
        <div className="grid gap-2.5">
          {(
            [
              ["Overdue", finance.overdue, "#e5484d"],
              ["In this month", finance.moneyIn, "var(--primary)"],
              ["Out this month", finance.moneyOut, "#9ca3af"],
            ] as const
          ).map(([label, v, color]) => (
            <div
              key={label}
              className="grid grid-cols-[96px_1fr_auto] items-center gap-2.5 text-[13px]"
            >
              <span className="text-muted-foreground">{label}</span>
              <span className="h-1.5 rounded-full bg-muted">
                <span
                  className="block h-1.5 rounded-full"
                  style={{
                    width: `${flowMax ? Math.max((Number(v) / flowMax) * 100, Number(v) ? 3 : 0) : 0}%`,
                    background: color,
                  }}
                />
              </span>
              <strong className="tabular-nums">{formatMoney(v, "").trim()}</strong>
            </div>
          ))}
        </div>
      </Panel>
    ) : null,
  };
  const layout = layoutFor(roleKey);
  const shown = layout.cards.filter((k) => cards[k] !== null);
  const away = leave?.offToday ?? [];
  const newItems = actionsAllowed.map((a) => NEW_ITEMS[a]);

  return (
    <div className="grid max-w-[1180px] gap-5">
      {/* the hero: a card on a faint grid, the greeting and the one thing that matters now */}
      <section className="relative overflow-hidden rounded-3xl border bg-card bg-[linear-gradient(to_right,rgb(23_24_28/0.055)_1px,transparent_1px),linear-gradient(to_bottom,rgb(23_24_28/0.055)_1px,transparent_1px)] bg-[size:32px_32px] px-5 py-6 sm:px-8 sm:py-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="grid gap-2">
            <p className="text-xs font-medium text-muted-foreground">{dateLine}</p>
            <h1 className="text-3xl leading-tight font-extrabold tracking-tight sm:text-4xl">
              {hello}
              {firstName ? `, ${firstName}` : ""}
              <span className="text-brand">.</span>
            </h1>
          </div>
          <NewMenu items={newItems} />
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
          <div
            className={cn(
              "flex min-w-0 flex-wrap items-center gap-3 rounded-2xl border bg-card/90 py-2.5 pr-2.5 pl-4 shadow-sm",
              headline.red && "border-[#f3c4c6] bg-[#fff7f7]",
            )}
          >
            {allClear ? (
              <Sparkles className="size-5 text-[#1d7a52]" aria-hidden />
            ) : headline.red ? (
              <CircleAlert className="size-5 text-[#c4272d]" aria-hidden />
            ) : (
              <Hourglass className="size-5 text-muted-foreground" aria-hidden />
            )}
            <p className="text-[15px] font-semibold sm:text-base">{headline.text}</p>
            {headline.action && (
              <Link
                href={headline.action.href}
                className={cn(
                  "inline-flex h-8 items-center gap-1 rounded-full px-3.5 text-sm font-semibold",
                  headline.red
                    ? "bg-[#c4272d] text-white hover:brightness-110"
                    : "bg-foreground text-background hover:opacity-90",
                )}
              >
                {headline.action.label} <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            )}
          </div>

          {/* the next holiday this week */}
          {leave?.holiday && (
            <Link
              href="/dashboard/holidays"
              className="flex items-center gap-2 text-sm text-muted-foreground"
            >
              <CalendarHeart className="size-4 text-brand" aria-hidden />
              <span>
                <span className="font-semibold text-foreground">
                  {leave.holiday.inDays === 0
                    ? "Today"
                    : leave.holiday.inDays === 1
                      ? "Tomorrow"
                      : `In ${leave.holiday.inDays} days`}
                </span>
                : {leave.holiday.name}
              </span>
            </Link>
          )}

          {/* 6. who is away, as faces */}
          {away.length > 0 && (
            <Link href="/dashboard/leave" className="flex items-center gap-2.5 text-sm">
              <span className="flex -space-x-2">
                {away.slice(0, 4).map((p) => (
                  <span
                    key={p.userId}
                    title={p.name}
                    className="flex size-8 items-center justify-center rounded-full border-2 border-card bg-muted text-[11px] font-bold"
                  >
                    {initials(p.name)}
                  </span>
                ))}
              </span>
              <span className="text-muted-foreground">
                {away
                  .slice(0, 2)
                  .map((p) => p.name.split(" ")[0])
                  .join(", ")}
                {away.length > 2 ? ` +${away.length - 2}` : ""} away today
              </span>
            </Link>
          )}
        </div>
      </section>

      {/* 2. four numbers to scan */}
      {tiles.length > 0 && (
        <div
          className={cn(
            "grid grid-cols-2 gap-3",
            tiles.length === 3 ? "lg:grid-cols-3" : tiles.length >= 4 && "lg:grid-cols-4",
          )}
        >
          {tiles.map(({ key, ...t }) => (
            <Tile key={key} {...t} />
          ))}
        </div>
      )}

      {/* 3, 4 and the money: ordered by what this role needs first */}
      {layout.dayFirst && dayPanel}
      {shown.length > 0 && (
        <div className={cn("grid items-start gap-4", shown.length > 1 && "lg:grid-cols-2")}>
          {shown.map((k) => (
            <div key={k} className="grid">
              {cards[k]}
            </div>
          ))}
        </div>
      )}
      {!layout.dayFirst && dayPanel}
    </div>
  );
}
