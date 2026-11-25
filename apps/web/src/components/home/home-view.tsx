import type { FinanceDashboard, HomeSummary, HomeTask, PaymentRow } from "@obd/application";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CircleAlert,
  CreditCard,
  FileText,
  FolderKanban,
  ListChecks,
  UserPlus,
  UsersRound,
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

/** "2026-12-02" → "2 Dec" */
const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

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
        "flex min-h-11 items-center justify-between rounded-[14px] px-3.5 text-sm hover:brightness-[0.98]",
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
  recent,
  hasPayments,
  actionsAllowed,
  today,
  hello,
}: {
  s: HomeSummary;
  finance: FinanceDashboard | null;
  recent: PaymentRow[];
  hasPayments: boolean;
  actionsAllowed: QuickAction[];
  today: string;
  hello: string;
}) {
  const ALL: Record<QuickAction, { label: string; href: string; icon: LucideIcon }> = {
    invoice: { label: "New invoice", href: "/dashboard/finance/invoices/new", icon: FileText },
    project: { label: "New project", href: "/dashboard/projects", icon: FolderKanban },
    expense: { label: "Add expense", href: "/dashboard/finance/expenses", icon: ArrowUpRight },
    client: { label: "Add client", href: "/dashboard/clients", icon: UserPlus },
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
      ? { label: "Unassigned tasks", n: s.unassignedTasks, href: "/dashboard/projects" }
      : null,
    s.overdueTasks?.count
      ? { label: "Overdue tasks in projects", n: s.overdueTasks.count, href: "/dashboard/projects" }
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
    <div className="mx-auto grid max-w-[1180px] gap-5">
      {/* banner */}
      <section className="bg-brand-gradient flex flex-wrap items-center gap-x-6 gap-y-4 rounded-3xl px-6 py-5 text-white shadow-[0_14px_34px_rgb(76_80_240/0.32)]">
        {s.myTasks && <ProgressRing done={done} total={ringTotal} />}
        <div className="grid gap-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-extrabold tracking-tight">
              {hello}
              {firstName ? `, ${firstName}` : ""}
            </h1>
            {s.myTasks && ringTotal > 0 && (
              <span className="rounded-full bg-white/20 px-2.5 py-1 text-xs font-semibold">
                {done} of {ringTotal} done · {ringTotal - done} left today
              </span>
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
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-white/30 bg-white/15 px-3 text-[13px] font-semibold hover:bg-white/25"
              >
                <a.icon className="size-3.5" aria-hidden />
                {a.label}
              </Link>
            ))}
          </nav>
        )}
      </section>

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {s.myTasks && (
          <TintCard tint="blue" icon={ListChecks} title="My next tasks" href="/dashboard/my-work">
            {s.myTasks.upcoming.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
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

        <TintCard tint="amber" icon={CircleAlert} title="Needs attention">
          {attention.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              All clear. Nothing needs you right now.
            </p>
          ) : (
            <div className="grid gap-2">
              {attention.map((a) => (
                <AttentionRow key={a.label} {...a} />
              ))}
            </div>
          )}
          {s.team && (
            <Link
              href="/dashboard/members"
              className="mt-3 flex justify-between border-t border-muted pt-3 text-[13px] text-muted-foreground hover:text-foreground"
            >
              <span>Seats used</span>
              <span className="tabular-nums">
                {s.team.seatsUsed} of {s.team.seatLimit}
              </span>
            </Link>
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
                color="#4255f5"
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

        {s.projects && (
          <TintCard
            tint="purple"
            icon={FolderKanban}
            title="Projects due soon"
            href="/dashboard/projects"
            linkLabel="All projects"
            className="md:col-span-2"
          >
            {s.projects.dueSoon.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No project deadlines in the next two weeks.
              </p>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {s.projects.dueSoon.slice(0, 6).map((p) => {
                  const pct = p.tasksTotal ? Math.round((p.tasksDone / p.tasksTotal) * 100) : 0;
                  return (
                    <Link
                      key={p.id}
                      href={`/dashboard/projects/${p.id}`}
                      className="grid gap-2 rounded-2xl border bg-[#f7f8fc] p-3.5 hover:border-primary/40"
                    >
                      <span className="truncate text-sm font-bold">{p.name}</span>
                      <span
                        className={cn(
                          "text-xs",
                          p.overdue ? "font-semibold text-destructive" : "text-muted-foreground",
                        )}
                      >
                        {p.clientName ? `${p.clientName} · ` : ""}
                        {p.overdue
                          ? `overdue since ${shortDate(p.dueDate)}`
                          : `due ${shortDate(p.dueDate)}`}
                      </span>
                      <span className="h-1.5 rounded bg-[#e4e7f0]">
                        <span
                          className="bg-brand-gradient block h-1.5 rounded"
                          style={{ width: `${pct}%` }}
                        />
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {p.tasksTotal
                          ? `${p.tasksDone} of ${p.tasksTotal} tasks done`
                          : "No tasks yet"}
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
          </TintCard>
        )}

        {hasPayments ? (
          <TintCard
            tint="teal"
            icon={CreditCard}
            title="Recent payments"
            href="/dashboard/finance/payments"
          >
            {recent.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No payments received this month yet.
              </p>
            ) : (
              <ul>
                {recent.map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center gap-2.5 border-b border-muted py-2.5 text-[13px] last:border-0"
                  >
                    <span className="flex size-[30px] shrink-0 items-center justify-center rounded-[10px] bg-[#e3f6f4] text-[#0f6e65]">
                      <ArrowDownLeft className="size-[15px]" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{p.contactName}</span>
                      <Link
                        href={`/dashboard/finance/invoices/${p.invoiceId}`}
                        className="text-xs text-muted-foreground hover:underline"
                      >
                        {p.invoiceNumber} · {shortDate(p.paymentDate)}
                      </Link>
                    </span>
                    <strong className="text-[#13703f] tabular-nums">
                      +{formatMoney(p.amount, "").trim()}
                    </strong>
                  </li>
                ))}
              </ul>
            )}
          </TintCard>
        ) : (
          s.team && (
            <TintCard tint="teal" icon={UsersRound} title="Team" href="/dashboard/members">
              <p className="text-[28px] font-extrabold tracking-tight">{s.team.members}</p>
              <p className="text-sm text-muted-foreground">
                {s.team.members === 1 ? "person" : "people"} · {s.team.seatsUsed} of{" "}
                {s.team.seatLimit} seats used
              </p>
            </TintCard>
          )
        )}
      </div>
    </div>
  );
}
