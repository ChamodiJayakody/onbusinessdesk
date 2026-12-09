import type { DayEvent } from "@obd/application";
import Link from "next/link";
import { cn } from "@/lib/utils";

const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
const hourLabel = (h: number) =>
  h === 0 || h === 24 ? "12am" : h === 12 ? "12pm" : h > 12 ? `${h - 12}pm` : `${h}am`;

/**
 * Today from morning to evening: meetings as blocks on a line, a "now" marker, all-day events
 * as chips above it, and how many of my tasks are due by the end of the day. Overlapping
 * meetings go on separate rows. Meetings already over are faded.
 */
export function DayTimeline({
  events,
  now,
  tasksDue,
}: {
  events: DayEvent[];
  /** "14:05" in the business's time zone. */
  now: string;
  tasksDue: number;
}) {
  const timed = events.filter((e) => !e.allDay && e.start && e.end);
  const allDay = events.filter((e) => e.allDay);

  const starts = timed.map((e) => minutes(e.start!));
  const ends = timed.map((e) => minutes(e.end!));
  const nowMin = minutes(now);
  // the visible span: 8am–6pm, stretched (in two-hour steps) to fit the meetings and now
  const from = Math.min(8, ...[...starts, nowMin].map((m) => Math.floor(m / 120) * 2)) * 60;
  const to =
    Math.min(24, Math.max(18, ...[...ends, nowMin + 30].map((m) => Math.ceil(m / 120) * 2))) * 60;
  const pct = (m: number) => ((Math.min(Math.max(m, from), to) - from) / (to - from)) * 100;

  // put each meeting on the first row where it doesn't overlap the one before
  const rows: number[] = [];
  const placed = timed.map((e) => {
    const s = minutes(e.start!);
    const end = Math.max(minutes(e.end!), s + 15);
    let row = rows.findIndex((last) => last <= s);
    if (row === -1) row = rows.push(end) - 1;
    else rows[row] = end;
    return { e, s, end, row };
  });
  const rowCount = Math.max(rows.length, 1);
  const hours: number[] = [];
  for (let h = from / 60; h <= to / 60; h += 2) hours.push(h);

  return (
    <div className="grid gap-3">
      {(allDay.length > 0 || tasksDue > 0) && (
        <div className="flex flex-wrap items-center gap-2">
          {allDay.map((e) => (
            <Link
              key={e.id}
              href={`/dashboard/calendar/events/${e.id}`}
              className="rounded-full border bg-muted/60 px-3 py-1 text-xs font-semibold hover:bg-muted"
            >
              All day · {e.title}
            </Link>
          ))}
          {tasksDue > 0 && (
            <Link
              href="/dashboard/tasks"
              className="ml-auto rounded-full border px-3 py-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              {tasksDue} task{tasksDue === 1 ? "" : "s"} due by the end of the day
            </Link>
          )}
        </div>
      )}

      <div className="overflow-x-auto">
        <div className="relative min-w-[520px]" style={{ height: 22 + rowCount * 46 }}>
          {/* hour marks */}
          {hours.map((h, i) => (
            <div
              key={h}
              className="absolute top-0 bottom-0 border-l border-dashed border-border"
              style={{ left: `${pct(h * 60)}%` }}
            >
              <span
                className={cn(
                  "absolute top-0 text-[10.5px] whitespace-nowrap text-muted-foreground tabular-nums",
                  i === 0 ? "left-1" : i === hours.length - 1 ? "right-1" : "-translate-x-1/2",
                )}
              >
                {hourLabel(h)}
              </span>
            </div>
          ))}

          {/* the meetings */}
          {placed.map(({ e, s, end, row }) => {
            const over = end <= nowMin;
            return (
              <Link
                key={e.id}
                href={`/dashboard/calendar/events/${e.id}`}
                title={`${e.start}–${e.end} · ${e.title}`}
                className={cn(
                  "absolute flex min-w-0 flex-col justify-center overflow-hidden rounded-lg border px-2 text-xs transition hover:brightness-95",
                  over
                    ? "border-border bg-muted text-muted-foreground"
                    : "border-primary/25 bg-secondary text-foreground",
                )}
                style={{
                  left: `${pct(s)}%`,
                  width: `max(${pct(end) - pct(s)}%, 28px)`,
                  top: 22 + row * 46,
                  height: 38,
                }}
              >
                <span className="truncate font-semibold">{e.title}</span>
                <span className="truncate text-[10.5px] opacity-75 tabular-nums">{e.start}</span>
              </Link>
            );
          })}

          {/* now */}
          {nowMin >= from && nowMin <= to && (
            <div
              aria-label={`Now, ${now}`}
              className="pointer-events-none absolute top-4 bottom-0 w-0.5 rounded-full bg-[#e5484d]"
              style={{ left: `${pct(nowMin)}%` }}
            >
              <span className="absolute -top-1 left-1/2 size-2 -translate-x-1/2 rounded-full bg-[#e5484d]" />
            </div>
          )}

          {timed.length === 0 && (
            <p className="absolute inset-x-0 top-1/2 text-center text-sm text-muted-foreground">
              No meetings today.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
