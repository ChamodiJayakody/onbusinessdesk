import { CALENDAR_KINDS, eventFormOptions, getCalendar, type CalendarKind } from "@obd/application";
import { addDays, addMonths, isIsoDate, isMonth, monthGrid } from "@obd/domain";
import { CalendarPlus, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import {
  AgendaRow,
  CalendarChip,
  KIND_DOTS,
  KIND_LABELS,
} from "@/components/calendar/calendar-bits";
import { EventForm } from "@/components/calendar/event-form";
import { FormError } from "@/components/form-error";
import { Modal } from "@/components/modal";
import { PageHeader } from "@/components/page-header";
import { CalendarLinkPanel } from "./calendar-link";
import { Notice } from "@/components/time/time-bits";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MAX_IN_CELL = 3;

const monthTitle = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
const dayTitle = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });

/** The business calendar: a month grid or a two-week agenda. */
export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{
    view?: string;
    month?: string;
    date?: string;
    show?: string;
    mine?: string;
    error?: string;
    message?: string;
    new?: string;
    link?: string;
  }>;
}) {
  const { actor, org } = await requireActiveOrg();
  const sp = await searchParams;
  const view = sp.view === "agenda" ? "agenda" : "month";
  const mine = sp.mine === "1";
  const shown = sp.show
    ? (sp.show
        .split(",")
        .filter((k) => (CALENDAR_KINDS as readonly string[]).includes(k)) as CalendarKind[])
    : undefined;

  // first a cheap call for today, then the range we need
  const todayGuess = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo" }).format(
    new Date(),
  );
  const month = sp.month && isMonth(sp.month) ? sp.month : todayGuess.slice(0, 7);
  const agendaStart = sp.date && isIsoDate(sp.date) ? sp.date : todayGuess;
  const grid = monthGrid(month);
  const [from, to] =
    view === "month" ? [grid[0]!, grid[41]!] : [agendaStart, addDays(agendaStart, 13)];
  const feed = await getCalendar(getDb(), actor, org.id, { from, to, kinds: shown, mine });

  const active = new Set(shown ?? feed.kinds);
  // New event opens over the calendar (?new=<day>)
  const newDay = feed.canCreate && sp.new && isIsoDate(sp.new) ? sp.new : null;
  const eventOptions = newDay ? await eventFormOptions(getDb(), actor, org.id) : null;
  const link = (over: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    const all = {
      view,
      month: view === "month" ? month : undefined,
      date: view === "agenda" ? agendaStart : undefined,
      show: sp.show,
      mine: mine ? "1" : undefined,
      ...over,
    };
    for (const [k, v] of Object.entries(all)) if (v) q.set(k, v);
    return `/dashboard/calendar?${q}`;
  };
  const toggleKind = (k: CalendarKind) => {
    const next = feed.kinds.filter((x) => (x === k ? !active.has(x) : active.has(x)));
    return link({ show: next.length === feed.kinds.length ? undefined : next.join(",") || "none" });
  };
  const byDay = new Map<string, typeof feed.items>();
  for (const item of feed.items)
    for (const d of item.days) byDay.set(d, [...(byDay.get(d) ?? []), item]);

  const prev =
    view === "month"
      ? link({ month: addMonths(month, -1) })
      : link({ date: addDays(agendaStart, -14) });
  const next =
    view === "month"
      ? link({ month: addMonths(month, 1) })
      : link({ date: addDays(agendaStart, 14) });
  const title =
    view === "month"
      ? monthTitle(month)
      : `${dayTitle(from).split(" ").slice(1).join(" ")} – ${dayTitle(to).split(" ").slice(1).join(" ")}`;

  return (
    <div className="grid w-full max-w-7xl gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeader eyebrow="Operations" title="Calendar" />
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline">
            <Link href={link({ link: "1" })} scroll={false}>
              <CalendarPlus className="size-4" aria-hidden /> Add to Google Calendar
            </Link>
          </Button>
          {feed.canCreate && (
            <Button asChild size="sm">
              <Link
                href={link({
                  new: view === "month" && !grid.includes(feed.today) ? `${month}-01` : feed.today,
                })}
                scroll={false}
              >
                <Plus className="size-4" aria-hidden /> New event
              </Link>
            </Button>
          )}
        </div>
      </div>
      {sp.link === "1" && (
        <Modal title="Add your calendar to Google Calendar" closeHref={link({})}>
          <FormError message={sp.error} />
          <CalendarLinkPanel />
        </Modal>
      )}
      {newDay && eventOptions ? (
        <Modal title="New event" closeHref={link({})} wide>
          <FormError message={sp.error} />
          <EventForm options={eventOptions} date={newDay} meId={actor.userId} />
        </Modal>
      ) : (
        <FormError message={sp.error} />
      )}
      <Notice message={sp.message} />

      {/* toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <Button asChild variant="outline" size="sm" aria-label="Earlier">
            <Link href={prev}>
              <ChevronLeft className="size-4" aria-hidden />
            </Link>
          </Button>
          <h2 className="min-w-48 text-center text-lg font-bold">{title}</h2>
          <Button asChild variant="outline" size="sm" aria-label="Later">
            <Link href={next}>
              <ChevronRight className="size-4" aria-hidden />
            </Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href={link({ month: feed.today.slice(0, 7), date: feed.today })}>Today</Link>
          </Button>
        </div>
        <div className="flex rounded-lg border bg-card p-0.5 text-sm">
          {(["month", "agenda"] as const).map((v) => (
            <Link
              key={v}
              href={link({
                view: v,
                month:
                  v === "month" ? (view === "agenda" ? agendaStart.slice(0, 7) : month) : undefined,
                date:
                  v === "agenda"
                    ? view === "month" && !grid.includes(feed.today)
                      ? `${month}-01`
                      : feed.today
                    : undefined,
              })}
              aria-current={view === v ? "page" : undefined}
              className={cn(
                "rounded-md px-3 py-1 font-medium",
                view === v
                  ? "bg-secondary text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {v === "month" ? "Month" : "Agenda"}
            </Link>
          ))}
        </div>
      </div>

      {/* what to show */}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {feed.kinds.map((k) => (
          <Link
            key={k}
            href={toggleKind(k)}
            aria-pressed={active.has(k)}
            className={cn(
              "flex items-center gap-1.5 rounded-full border px-3 py-1 transition",
              active.has(k)
                ? "bg-card font-semibold"
                : "text-muted-foreground opacity-60 hover:opacity-100",
            )}
          >
            <span className={cn("size-2.5 rounded-full", KIND_DOTS[k])} aria-hidden />
            {KIND_LABELS[k]}
          </Link>
        ))}
        <Link
          href={link({ mine: mine ? undefined : "1" })}
          aria-pressed={mine}
          className={cn(
            "rounded-full border px-3 py-1 transition",
            mine
              ? "border-primary bg-secondary font-semibold text-primary"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          Only mine
        </Link>
      </div>

      {view === "month" ? (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <div className="grid min-w-[720px] grid-cols-7">
            {WEEKDAYS.map((d) => (
              <div
                key={d}
                className="border-b px-2 py-2 text-xs font-semibold text-muted-foreground"
              >
                {d}
              </div>
            ))}
            {grid.map((d, i) => {
              const items = byDay.get(d) ?? [];
              const inMonth = d.startsWith(month);
              const isToday = d === feed.today;
              return (
                <div
                  key={d}
                  className={cn(
                    "group relative grid min-h-28 content-start gap-1 border-b p-1.5",
                    i % 7 !== 6 && "border-r",
                    i >= 35 && "border-b-0",
                    !inMonth && "bg-muted/40",
                  )}
                >
                  <div className="flex items-center justify-between">
                    <Link
                      href={link({ view: "agenda", date: d, month: undefined })}
                      className={cn(
                        "flex size-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums hover:bg-muted",
                        !inMonth && "text-muted-foreground",
                        isToday && "bg-primary text-primary-foreground hover:bg-primary",
                      )}
                    >
                      {Number(d.slice(8))}
                    </Link>
                    {feed.canCreate && (
                      <Link
                        href={link({ new: d })}
                        scroll={false}
                        aria-label={`New event on ${dayTitle(d)}`}
                        className="flex size-6 items-center justify-center rounded-md text-muted-foreground opacity-0 transition group-hover:opacity-100 hover:bg-muted hover:text-foreground focus-visible:opacity-100"
                      >
                        <Plus className="size-3.5" aria-hidden />
                      </Link>
                    )}
                  </div>
                  {items.slice(0, MAX_IN_CELL).map((item) => (
                    <CalendarChip key={item.key} item={item} />
                  ))}
                  {items.length > MAX_IN_CELL && (
                    <Link
                      href={link({ view: "agenda", date: d, month: undefined })}
                      className="px-1.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                    >
                      +{items.length - MAX_IN_CELL} more
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="grid gap-4">
          {Array.from({ length: 14 }, (_, i) => addDays(agendaStart, i)).map((d) => {
            const items = byDay.get(d) ?? [];
            if (!items.length && d !== feed.today) return null;
            return (
              <section key={d} className="grid gap-2">
                <h3 className={cn("text-sm font-bold", d === feed.today && "text-primary")}>
                  {dayTitle(d)}
                  {d === feed.today && " · Today"}
                </h3>
                {items.length ? (
                  <ul className="divide-y rounded-lg border bg-card">
                    {items.map((item) => (
                      <AgendaRow key={item.key} item={item} />
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">Nothing today.</p>
                )}
              </section>
            );
          })}
          {feed.items.length === 0 && (
            <p className="rounded-lg border border-dashed bg-card p-6 text-center text-sm text-muted-foreground">
              Nothing in these two weeks.
            </p>
          )}
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Times are in {feed.timeZone.replace("_", " ")}.
      </p>
    </div>
  );
}
