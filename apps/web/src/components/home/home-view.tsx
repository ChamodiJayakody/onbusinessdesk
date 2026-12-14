import type { DayEvent, FinanceDashboard, HomeSummary, HomeTask } from "@obd/application";
import { formatEstimate, type Offering, type RoleKey } from "@obd/domain";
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
  ShoppingBasket,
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

export type QuickAction = "sale" | "stock" | "invoice" | "project" | "expense" | "client";

/** The shop at a glance (businesses that sell products). */
export type ShopToday = {
  currency: string;
  /** Null when this person can't use the counter. */
  takings: string | null;
  items: number | null;
  top: { name: string; sold: number }[];
  /** Products running low or out, fewest first (null-free: only counted products). */
  short: { name: string; left: number; unit: string | null }[];
  low: number;
  out: number;
};

const NEW_ITEMS: Record<QuickAction, { label: string; href: string }> = {
  sale: { label: "Sale", href: "/dashboard/counter" },
  stock: { label: "Stock in", href: "/dashboard/inventory" },
  invoice: { label: "Invoice", href: "/dashboard/finance/invoices/new" },
  project: { label: "Project", href: "/dashboard/projects?tab=new" },
  expense: { label: "Expense", href: "/dashboard/finance/expenses?tab=new" },
  client: { label: "Client", href: "/dashboard/clients?tab=new" },
};

/** A frosted glass card (Synthex look) with a light title row and a round "open" button. */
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
    <section className={cn("glass grid content-start gap-4 rounded-[24px] p-5 sm:p-6", className)}>
      <div className="flex items-center gap-2.5">
        <span className="flex size-8 items-center justify-center rounded-full bg-white/70 shadow-[inset_0_0_0_1px_rgb(22_51_68/0.06)]">
          <Icon className="size-4 text-(--sx-ink-soft)" aria-hidden />
        </span>
        <h2 className="text-[15px] font-medium text-(--sx-ink)">{title}</h2>
        <span className="ml-auto flex items-center gap-3">
          {aside}
          {href && (
            <Link
              href={href}
              className="inline-flex h-8 items-center gap-1 rounded-full bg-white/70 px-3 text-xs font-medium text-(--sx-ink-soft) shadow-[inset_0_0_0_1px_rgb(22_51_68/0.06)] transition hover:bg-white hover:text-(--sx-ink)"
            >
              {linkLabel} <ArrowRight className="size-3" aria-hidden />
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
        "glass group grid content-between gap-4 rounded-[22px] p-4 transition hover:bg-white/80 sm:p-5",
        zero && "opacity-70 hover:opacity-100",
      )}
    >
      <span className="flex items-center justify-between text-[13px] text-(--sx-ink-soft)">
        {label}
        <span className="flex size-7 items-center justify-center rounded-full bg-white/70 opacity-0 transition group-hover:opacity-100">
          <ArrowRight className="size-3.5" aria-hidden />
        </span>
      </span>
      <span>
        <span
          className={cn(
            "figures block leading-none text-(--sx-ink)",
            value.length > 12
              ? "text-[23px]"
              : value.length > 9
                ? "text-[28px]"
                : value.length > 6
                  ? "text-[34px]"
                  : "text-[46px]",
            red && !zero && "text-[#b3262c]",
          )}
        >
          {value}
        </span>
        {sub && (
          <span
            className={cn(
              "mt-2 inline-block text-xs",
              red && !zero
                ? "rounded-lg bg-[#b3262c]/10 px-2 py-0.5 leading-snug font-medium text-[#b3262c]"
                : "text-(--sx-ink-soft)",
            )}
          >
            {sub}
          </span>
        )}
      </span>
    </Link>
  );
}

/**
 * What clients owe, on a half-ring gauge (Synthex style): the red part of the ring is the share
 * that is overdue, also written in the small pill above the number.
 */
function MoneyGauge({ owed, overdue, label }: { owed: number; overdue: number; label: string }) {
  const pct = owed > 0 ? Math.min(100, Math.round((overdue / owed) * 100)) : 0;
  return (
    <div className="relative mx-auto w-full max-w-[300px]">
      <svg viewBox="0 0 240 128" className="w-full" aria-hidden>
        <path
          d="M20 118a100 100 0 0 1 200 0"
          fill="none"
          stroke="color-mix(in oklab, var(--sx-ink) 12%, transparent)"
          strokeWidth="5"
          strokeLinecap="round"
        />
        {pct > 0 && (
          <path
            d="M20 118a100 100 0 0 1 200 0"
            fill="none"
            stroke="#b3262c"
            strokeWidth="5"
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={`${pct} 100`}
          />
        )}
      </svg>
      <div className="absolute inset-x-0 bottom-0 grid justify-items-center gap-1.5 text-center">
        <span
          className={cn(
            "rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
            pct > 0 ? "bg-[#b3262c] text-white" : "bg-(--sx-ink) text-white",
          )}
        >
          {pct > 0 ? `${pct}% overdue` : "Nothing overdue"}
        </span>
        <span
          className={cn(
            "figures leading-none text-(--sx-ink)",
            label.length > 14 ? "text-[26px]" : "text-[32px]",
          )}
        >
          {label}
        </span>
        <span className="text-xs text-(--sx-ink-soft)">Clients owe you</span>
      </div>
    </div>
  );
}

/** The hero's wash, in the business's colours: deep main colour at the top, fading to a soft tint. */
const HERO_BG =
  "radial-gradient(70% 60% at 90% 0%, rgb(255 255 255 / 0.28), transparent 70%), linear-gradient(180deg, var(--sx-deep) 0%, color-mix(in oklab, var(--sx-deep) 50%, var(--sx-mid)) 30%, var(--sx-mid) 56%, color-mix(in oklab, var(--sx-mid) 30%, white) 80%, var(--sx-soft) 100%)";

function TaskRow({ task, today }: { task: HomeTask; today: string }) {
  const due = task.dueDate ? dueLabel(task.dueDate, today) : null;
  return (
    <li className="flex items-center gap-3 py-3">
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
            due.late ? "bg-[#b3262c]/10 text-[#b3262c]" : "bg-white/75 text-(--sx-ink-soft)",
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
  offering = "both",
  shop = null,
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
  /** What the business sells: a products business leads with the shop, not tasks. */
  offering?: Offering;
  shop?: ShopToday | null;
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
      : shop && shop.out > 0
        ? {
            text: `${plural(shop.out, "product is", "products are")} out of stock.`,
            action: { label: "Stock in", href: "/dashboard/inventory?state=out" },
            red: true,
          }
        : shop && shop.low > 0
          ? {
              text: `${plural(shop.low, "product is", "products are")} running low.`,
              action: { label: "See stock", href: "/dashboard/inventory?state=low" },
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
  const servicesToo = offering !== "products";
  const tiles = [
    shop &&
      shop.takings !== null && {
        key: "takings",
        label: "Takings today",
        value: formatMoney(shop.takings, shop.currency),
        sub: shop.items ? plural(shop.items, "item") + " sold" : null,
        href: "/dashboard/counter",
        zero: Number(shop.takings) === 0,
      },
    shop &&
      !servicesToo && {
        key: "stock",
        label: "Low stock",
        value: String(shop.low + shop.out),
        sub: shop.out ? `${shop.out} out` : null,
        href: "/dashboard/inventory",
        red: shop.out > 0,
        zero: shop.low + shop.out === 0,
      },
    servicesToo &&
      my && {
        key: "due",
        label: "Due today",
        value: String(dueToday),
        sub: my.doneToday ? `${my.doneToday} done so far` : null,
        href: "/dashboard/tasks",
        zero: dueToday === 0,
      },
    servicesToo &&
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
  const cards: Record<"shop" | "tasks" | "money", React.ReactNode> = {
    shop: shop ? (
      <Panel
        title="Shop today"
        icon={ShoppingBasket}
        href={shop.takings !== null ? "/dashboard/counter" : "/dashboard/inventory"}
        linkLabel={shop.takings !== null ? "Counter" : "Inventory"}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid content-start gap-1.5">
            <p className="text-xs font-semibold text-(--sx-ink-soft) uppercase">Best sellers</p>
            {shop.top.length === 0 ? (
              <p className="text-sm text-(--sx-ink-soft)">No sales yet today.</p>
            ) : (
              <ul className="grid gap-1 text-sm">
                {shop.top.map((t) => (
                  <li key={t.name} className="flex justify-between gap-2">
                    <span className="truncate">{t.name}</span>
                    <strong className="figures font-normal">{t.sold}</strong>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="grid content-start gap-1.5">
            <p className="text-xs font-semibold text-(--sx-ink-soft) uppercase">Running out</p>
            {shop.short.length === 0 ? (
              <p className="text-sm text-(--sx-ink-soft)">Stock looks fine.</p>
            ) : (
              <ul className="grid gap-1 text-sm">
                {shop.short.map((t) => (
                  <li key={t.name} className="flex justify-between gap-2">
                    <span className="truncate">{t.name}</span>
                    <strong
                      className={cn(
                        "figures font-normal",
                        t.left <= 0 ? "text-[#b3262c]" : "text-[#8a5300]",
                      )}
                    >
                      {t.left <= 0 ? "out" : `${t.left} left`}
                    </strong>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Panel>
    ) : null,
    tasks:
      my && servicesToo ? (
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
            <ul className="divide-y divide-black/[0.06]">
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
        <MoneyGauge
          owed={Number(finance.owed)}
          overdue={Number(finance.overdue)}
          label={formatMoney(finance.owed, finance.currency)}
        />
        <div className="grid gap-2.5">
          {(
            [
              ["Overdue", finance.overdue, "#b3262c"],
              ["In this month", finance.moneyIn, "var(--primary)"],
              ["Out this month", finance.moneyOut, "#9fb0b8"],
            ] as const
          ).map(([label, v, color]) => (
            <div
              key={label}
              className="grid grid-cols-[96px_1fr_auto] items-center gap-2.5 text-[13px]"
            >
              <span className="text-(--sx-ink-soft)">{label}</span>
              <span className="h-1 rounded-full bg-(--sx-ink)/[0.08]">
                <span
                  className="block h-1 rounded-full"
                  style={{
                    width: `${flowMax ? Math.max((Number(v) / flowMax) * 100, Number(v) ? 3 : 0) : 0}%`,
                    background: color,
                  }}
                />
              </span>
              <strong className="figures text-[15px] font-normal text-(--sx-ink)">
                {formatMoney(v, "").trim()}
              </strong>
            </div>
          ))}
        </div>
      </Panel>
    ) : null,
  };
  const layout = layoutFor(roleKey);
  // a products business leads with the shop; one that does both puts it beside the tasks
  const order: ("shop" | "tasks" | "money")[] = servicesToo
    ? [...layout.cards.slice(0, 1), "shop", ...layout.cards.slice(1)]
    : ["shop", ...layout.cards];
  const shown = order.filter((k) => cards[k] !== null);
  const away = leave?.offToday ?? [];
  const newItems = actionsAllowed.map((a) => NEW_ITEMS[a]);

  return (
    <div className="sx grid max-w-[1180px] gap-5 text-(--sx-ink)">
      {/* the hero: a slate-to-mint wash with the greeting, the one thing that matters now and the
          four numbers to scan, on glass */}
      <section
        data-hero
        className="relative overflow-hidden rounded-[30px] px-4 pt-6 pb-4 shadow-[0_20px_50px_rgb(22_51_68/0.12)] sm:px-7 sm:pt-8 sm:pb-6"
        style={{ background: HERO_BG }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4 px-1">
          <div className="grid gap-1.5">
            <p className="text-xs font-medium tracking-wide text-white/80">{dateLine}</p>
            <h1 className="text-[30px] leading-tight font-semibold tracking-tight text-white sm:text-[36px]">
              {hello}
              {firstName ? `, ${firstName}` : ""}
              <span className="text-brand">.</span>
            </h1>
          </div>
          <NewMenu items={newItems} />
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-x-5 gap-y-3 px-1">
          <div
            className={cn(
              "flex min-w-0 flex-wrap items-center gap-3 rounded-full border py-2 pr-2 pl-4 backdrop-blur-md",
              headline.red ? "border-white/25 bg-[#7a1c22]/45" : "border-white/25 bg-(--sx-ink)/30",
            )}
          >
            {allClear ? (
              <Sparkles className="size-5 text-white" aria-hidden />
            ) : headline.red ? (
              <CircleAlert className="size-5 text-white" aria-hidden />
            ) : (
              <Hourglass className="size-5 text-white" aria-hidden />
            )}
            <p className="text-[15px] font-medium text-white sm:text-base">{headline.text}</p>
            {headline.action && (
              <Link
                href={headline.action.href}
                className={cn(
                  "inline-flex h-8 items-center gap-1 rounded-full px-3.5 text-sm font-semibold transition",
                  headline.red
                    ? "bg-white text-[#b3262c] hover:bg-white/90"
                    : "bg-white text-(--sx-ink) hover:bg-white/90",
                )}
              >
                {headline.action.label} <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {/* the next holiday this week */}
            {leave?.holiday && (
              <Link
                href="/dashboard/holidays"
                className="flex items-center gap-2 text-sm text-white/90 hover:text-white"
              >
                <CalendarHeart className="size-4" aria-hidden />
                <span>
                  <span className="font-semibold">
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

            {/* who is away, as faces */}
            {away.length > 0 && (
              <Link
                href="/dashboard/leave"
                className="flex items-center gap-2.5 text-sm text-white/90 hover:text-white"
              >
                <span className="flex -space-x-2">
                  {away.slice(0, 4).map((p) => (
                    <span
                      key={p.userId}
                      title={p.name}
                      className="flex size-8 items-center justify-center rounded-full border-2 border-white/70 bg-white/85 text-[11px] font-bold text-(--sx-ink)"
                    >
                      {initials(p.name)}
                    </span>
                  ))}
                </span>
                <span>
                  {away
                    .slice(0, 2)
                    .map((p) => p.name.split(" ")[0])
                    .join(", ")}
                  {away.length > 2 ? ` +${away.length - 2}` : ""} away today
                </span>
              </Link>
            )}
          </div>
        </div>

        {/* four numbers to scan, on glass over the mint end of the wash */}
        {tiles.length > 0 && (
          <div
            className={cn(
              "mt-8 grid grid-cols-2 gap-3",
              tiles.length === 3
                ? "lg:grid-cols-3"
                : tiles.length === 4
                  ? "lg:grid-cols-4"
                  : tiles.length >= 5 && "sm:grid-cols-3 lg:grid-cols-5",
            )}
          >
            {tiles.map(({ key, ...t }) => (
              <Tile key={key} {...t} />
            ))}
          </div>
        )}
      </section>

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
