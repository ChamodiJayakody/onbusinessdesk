import type { FinanceDashboard, HomeSummary, HomeTask, UpcomingEvent } from "@obd/application";
import { formatEstimate, whenLabel, type Celebration } from "@obd/domain";
import {
  ArrowUpRight,
  Cake,
  CalendarDays,
  CircleAlert,
  FileText,
  FolderKanban,
  ListChecks,
  PartyPopper,
  UserPlus,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { CelebrationCard } from "./celebration-card";
import { MiniCalendar } from "./mini-calendar";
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
  calendarMonth = null,
  celebrations = null,
  orgName = "",
  meId,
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
  /** This month's days that have events or due dates (for the mini calendar). */
  calendarMonth?: { month: string; busyDays: Record<string, number> } | null;
  /** Team birthdays and work anniversaries around today. */
  celebrations?: Celebration[] | null;
  orgName?: string;
  meId?: string;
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
  // the hero: a summary sentence, the business's initials as a faded mark, the section chips
  const dueToday = s.myTasks?.dueNow ?? 0;
  const eventsToday = events?.filter((e) => e.date === today).length ?? 0;
  const summaryLine = [
    s.myTasks
      ? dueToday
        ? `${dueToday} task${dueToday === 1 ? "" : "s"} due`
        : "Nothing due today"
      : null,
    events
      ? eventsToday
        ? `${eventsToday} meeting${eventsToday === 1 ? "" : "s"} today`
        : null
      : null,
    finance && Number(finance.owed) > 0
      ? `${formatMoney(finance.owed, finance.currency)} to collect`
      : null,
  ].filter((x): x is string => Boolean(x));
  const monogram = (orgName || firstName || "ob")
    .split(/\s+/)
    .filter((w) => /^[\p{L}\p{N}]/u.test(w))
    .slice(0, 3)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  const moneyNo = 2;
  const teamNo = finance ? 3 : 2;
  const chapters = [
    { id: "today", label: "01 Today" },
    ...(finance ? [{ id: "money", label: "02 Money" }] : []),
    ...(celebrations?.length ? [{ id: "team", label: `0${teamNo} Team` }] : []),
  ];
  const topCelebration = celebrations?.[0] ?? null;
  const flowMax = finance
    ? Math.max(Number(finance.owed), Number(finance.moneyIn), Number(finance.moneyOut))
    : 0;

  return (
    <div className="grid max-w-[1180px] gap-6">
      {/* the hero: warm glow, the business's initials as a large faded mark, a big greeting */}
      <section className="relative isolate overflow-hidden rounded-3xl border border-[#ece6da] bg-[#faf7f0] px-5 py-6 sm:px-8 sm:py-8">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute -top-24 -left-16 size-80 rounded-full bg-brand opacity-25 blur-3xl" />
          <div className="absolute -right-10 -bottom-32 size-96 rounded-full bg-brand opacity-20 blur-3xl" />
          <div className="absolute top-10 left-1/3 size-56 rounded-full bg-[#fff1cc] opacity-70 blur-3xl" />
          <span className="absolute -bottom-10 left-4 text-[180px] leading-none font-black tracking-tighter text-[#17181c]/[0.045] select-none sm:text-[240px]">
            {monogram}
          </span>
        </div>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_290px] lg:items-start">
          <div className="grid content-start gap-4">
            <p className="text-[11px] font-semibold tracking-[0.28em] text-muted-foreground uppercase">
              01 — Today · {dateLine}
            </p>
            <h1 className="text-4xl leading-[1.05] font-extrabold tracking-tight text-[#17181c] sm:text-5xl">
              {hello}
              {firstName ? `, ${firstName}` : ""}
              <span className="text-brand">.</span>
            </h1>
            {summaryLine.length > 0 && (
              <p className="max-w-xl text-[15px] text-[#5b5e66]">{summaryLine.join(" · ")}</p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {s.myTasks && ringTotal > 0 && (
                <span className="flex items-center gap-2 rounded-full border border-white/80 bg-white/70 py-1 pr-3 pl-1 text-xs font-semibold shadow-sm backdrop-blur">
                  <span className="text-[#17181c]">
                    <ProgressRing done={done} total={ringTotal} />
                  </span>
                  {done} of {ringTotal} done today
                </span>
              )}
              {weekMinutes !== null && (
                <Link
                  href="/dashboard/time"
                  className="rounded-full border border-white/80 bg-white/70 px-3 py-1.5 text-xs font-semibold shadow-sm backdrop-blur hover:bg-white"
                >
                  {formatEstimate(weekMinutes)} logged this week
                </Link>
              )}
            </div>
            {actions.length > 0 && (
              <nav aria-label="Quick actions" className="flex flex-wrap gap-2 pt-1">
                {actions.map((a) => (
                  <Link
                    key={a.label}
                    href={a.href}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-white/80 bg-white/75 px-3.5 text-[12px] font-bold tracking-[0.08em] text-[#17181c] uppercase shadow-[0_2px_8px_rgb(60_50_30/0.08)] backdrop-blur transition hover:bg-white"
                  >
                    <a.icon className="size-3.5 text-[#b07800]" aria-hidden />
                    {a.label}
                  </Link>
                ))}
              </nav>
            )}
            {/* chips: jump to a section */}
            {chapters.length > 1 && (
              <nav aria-label="Sections" className="flex flex-wrap items-center gap-1.5 pt-2">
                {chapters.map((c, i) => (
                  <a
                    key={c.id}
                    href={`#${c.id}`}
                    className={cn(
                      "rounded-full border px-3 py-1 text-[10.5px] font-bold tracking-[0.18em] uppercase transition",
                      i === 0
                        ? "border-brand bg-white/80 text-[#17181c]"
                        : "border-white/80 bg-white/50 text-muted-foreground hover:bg-white/80 hover:text-foreground",
                    )}
                  >
                    {c.label}
                  </a>
                ))}
              </nav>
            )}
          </div>
          {(calendarMonth || topCelebration) && (
            <div className="grid content-start gap-3 sm:grid-cols-2 lg:grid-cols-1">
              {calendarMonth && (
                <MiniCalendar
                  month={calendarMonth.month}
                  today={today}
                  busyDays={calendarMonth.busyDays}
                />
              )}
              {topCelebration && (
                <div className="lg:-mt-6 lg:-ml-10">
                  <CelebrationCard
                    celebration={topCelebration}
                    more={(celebrations?.length ?? 1) - 1}
                    orgName={orgName}
                    meId={meId}
                  />
                </div>
              )}
            </div>
          )}
        </div>
        {/* a thin line in the business colour, like the VOM slide progress */}
        <div aria-hidden className="mt-6 h-px bg-[#e6dfd0]">
          <div className="h-px w-1/3 bg-brand" />
        </div>
      </section>

      <Chapter id="today" n={1} label="Today" title="Your work">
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
                          <span className="block font-normal">
                            {e.allDay ? "All day" : e.start}
                          </span>
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{e.title}</span>
                          {e.location && (
                            <span className="block truncate text-muted-foreground">
                              {e.location}
                            </span>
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
        </div>
      </Chapter>

      {finance && (
        <Chapter id="money" n={moneyNo} label="Money" title="Where the money stands">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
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
          </div>
        </Chapter>
      )}

      {celebrations && celebrations.length > 0 && (
        <Chapter id="team" n={teamNo} label="Team" title="Celebrations this week">
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {celebrations.map((c) => (
              <li
                key={`${c.userId}-${c.kind}`}
                className="flex items-center gap-3 rounded-xl border bg-card p-3"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#fff1cc] text-[#9a6a00]">
                  {c.kind === "birthday" ? (
                    <Cake className="size-5" aria-hidden />
                  ) : (
                    <PartyPopper className="size-5" aria-hidden />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{c.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {c.kind === "birthday"
                      ? "Birthday"
                      : `${c.years} year${c.years === 1 ? "" : "s"} in the team`}
                  </span>
                </span>
                <span className="text-[11px] font-bold tracking-[0.12em] text-[#b07800] uppercase">
                  {whenLabel(c.daysAway)}
                </span>
              </li>
            ))}
          </ul>
        </Chapter>
      )}
    </div>
  );
}

/** A numbered part of the home page: "02 — MONEY" in small spaced capitals, then a title. */
function Chapter({
  id,
  n,
  label,
  title,
  children,
}: {
  id: string;
  n: number;
  label: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="grid scroll-mt-6 gap-3">
      <div>
        <p className="text-[11px] font-semibold tracking-[0.28em] text-muted-foreground uppercase">
          {String(n).padStart(2, "0")} — {label}
        </p>
        <h2 id={`${id}-title`} className="text-lg font-extrabold tracking-tight">
          {title}
        </h2>
      </div>
      {children}
    </section>
  );
}
