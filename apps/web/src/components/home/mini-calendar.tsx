import { addMonths, monthGrid } from "@obd/domain";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

const DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

/**
 * A small month calendar like the one floating on the VOM page: today in the business colour,
 * a dot under days with events or due dates. A day opens that day in the Calendar.
 */
export function MiniCalendar({
  month,
  today,
  busyDays,
}: {
  month: string;
  today: string;
  busyDays: Record<string, number>;
}) {
  const title = new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return (
    <div className="w-full rounded-2xl border border-white/70 bg-white/75 p-3.5 shadow-[0_10px_30px_rgb(60_50_30/0.12)] backdrop-blur-md">
      <div className="mb-2 flex items-center justify-between">
        <Link
          href={`/dashboard/calendar?month=${addMonths(month, -1)}`}
          aria-label="Previous month in the calendar"
          className="flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
        >
          <ChevronLeft className="size-4" aria-hidden />
        </Link>
        <Link
          href={`/dashboard/calendar?month=${month}`}
          className="text-[11px] font-bold tracking-[0.18em] uppercase hover:underline"
        >
          {title}
        </Link>
        <Link
          href={`/dashboard/calendar?month=${addMonths(month, 1)}`}
          aria-label="Next month in the calendar"
          className="flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
        >
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      </div>
      <div className="grid grid-cols-7 gap-y-0.5 text-center text-[11px]">
        {DAYS.map((d) => (
          <span
            key={d}
            className="pb-1 font-semibold tracking-wider text-muted-foreground uppercase"
          >
            {d}
          </span>
        ))}
        {monthGrid(month).map((d) => {
          const inMonth = d.startsWith(month);
          const isToday = d === today;
          const busy = busyDays[d] ?? 0;
          return (
            <Link
              key={d}
              href={`/dashboard/calendar?view=agenda&date=${d}`}
              aria-label={`${d}${busy ? `, ${busy} item${busy === 1 ? "" : "s"}` : ""}`}
              className={cn(
                "relative mx-auto flex size-7 items-center justify-center rounded-lg font-semibold tabular-nums transition hover:bg-muted",
                !inMonth && "text-muted-foreground/50",
                isToday && "bg-brand text-brand-foreground shadow-sm hover:bg-brand",
              )}
            >
              {Number(d.slice(8))}
              {busy > 0 && !isToday && (
                <span aria-hidden className="absolute bottom-0.5 size-1 rounded-full bg-brand" />
              )}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
