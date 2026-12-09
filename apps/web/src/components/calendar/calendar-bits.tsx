import type { CalendarItem, CalendarKind } from "@obd/application";
import Link from "next/link";
import { cn } from "@/lib/utils";

export const KIND_LABELS: Record<CalendarKind, string> = {
  event: "Events",
  task: "Task due dates",
  project: "Project dates",
  invoice: "Invoices due",
  leave: "Leave",
};

/** One colour per kind; overdue things turn red, finished ones are struck through. */
export const KIND_STYLES: Record<CalendarKind, string> = {
  event: "bg-secondary text-primary border-primary/30",
  task: "bg-[#e0ecff] text-[#1e40af] border-[#bfd4fb]",
  project: "bg-[#efe9ff] text-[#5b21b6] border-[#ddd0fb]",
  invoice: "bg-[#fff3d6] text-[#8a4b05] border-[#f6dc9e]",
  leave: "bg-[#e3f5ec] text-[#17603f] border-[#bfe6d1]",
};
export const KIND_DOTS: Record<CalendarKind, string> = {
  event: "bg-primary",
  task: "bg-[#2563eb]",
  project: "bg-[#7c3aed]",
  invoice: "bg-[#d97706]",
  leave: "bg-[#1d7a52]",
};

/** A small coloured line in a day cell. */
export function CalendarChip({ item, compact = false }: { item: CalendarItem; compact?: boolean }) {
  return (
    <Link
      href={item.href}
      title={`${item.start ? `${item.start} ` : ""}${item.title}${item.sub ? ` · ${item.sub}` : ""}`}
      className={cn(
        "block truncate rounded-[5px] border px-1.5 py-0.5 text-[11.5px] leading-tight font-medium transition hover:brightness-95",
        KIND_STYLES[item.kind],
        item.overdue && "border-destructive/40 bg-destructive/10 text-destructive",
        item.done && "line-through opacity-60",
        compact && "text-[11px]",
      )}
    >
      {item.start && <span className="mr-1 font-bold tabular-nums">{item.start}</span>}
      {item.title}
    </Link>
  );
}

/** A full row in the agenda list. */
export function AgendaRow({ item }: { item: CalendarItem }) {
  return (
    <li>
      <Link
        href={item.href}
        className="flex items-center gap-3 px-3 py-2.5 text-sm transition-colors hover:bg-muted/50"
      >
        <span className={cn("size-2.5 shrink-0 rounded-full", KIND_DOTS[item.kind])} aria-hidden />
        <span className="w-24 shrink-0 text-muted-foreground tabular-nums">
          {item.allDay ? "All day" : `${item.start} – ${item.end}`}
        </span>
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              "block truncate font-medium",
              item.done && "line-through opacity-60",
              item.overdue && "text-destructive",
            )}
          >
            {item.title}
            {item.overdue && " · late"}
          </span>
          {item.sub && <span className="block truncate text-muted-foreground">{item.sub}</span>}
        </span>
        <span className="hidden text-xs text-muted-foreground sm:block">
          {KIND_LABELS[item.kind].replace(/s$/, "").replace("dates", "date")}
        </span>
      </Link>
    </li>
  );
}
