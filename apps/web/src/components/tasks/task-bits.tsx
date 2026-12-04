import { ArrowDown, ArrowUp, ChevronsUp, Equal } from "lucide-react";
import { initials } from "@/lib/initials";
import { TASK_PRIORITY_LABELS, TASK_STATUS_LABELS, TASK_TAG_LABELS } from "@/lib/labels";
import { cn } from "@/lib/utils";

const STATUS_STYLE: Record<string, string> = {
  todo: "bg-muted text-muted-foreground",
  in_progress: "bg-[#e6ecf4] text-[#1e3a5f]",
  in_review: "bg-[#fff3dc] text-[#9a5b00]",
  done: "bg-[#e2f5ea] text-[#13703f]",
};

export function TaskStatus({ status }: { status: string }) {
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap",
        STATUS_STYLE[status],
      )}
    >
      {TASK_STATUS_LABELS[status] ?? status}
    </span>
  );
}

const PRIORITY: Record<string, { icon: typeof ArrowUp; className: string }> = {
  low: { icon: ArrowDown, className: "text-muted-foreground" },
  medium: { icon: Equal, className: "text-[#475569]" },
  high: { icon: ArrowUp, className: "text-[#b45309]" },
  urgent: { icon: ChevronsUp, className: "text-destructive" },
};

/** The priority with an arrow, so it reads without relying on colour alone. */
export function TaskPriority({ priority }: { priority: string }) {
  const p = PRIORITY[priority] ?? PRIORITY.medium!;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap",
        p.className,
      )}
    >
      <p.icon className="size-3.5" aria-hidden />
      {TASK_PRIORITY_LABELS[priority] ?? priority}
    </span>
  );
}

export function TaskTag({ tag, empty = "—" }: { tag: string | null; empty?: string | null }) {
  if (!tag) return empty ? <span className="text-muted-foreground">{empty}</span> : null;
  return (
    <span
      className={cn(
        "rounded px-1.5 py-0.5 text-[11px] font-bold tracking-wide uppercase",
        tag === "qa" ? "bg-[#ede9fe] text-[#5b21b6]" : "bg-[#e0f2fe] text-[#075985]",
      )}
    >
      {TASK_TAG_LABELS[tag] ?? tag}
    </span>
  );
}

export function TaskProgress({ value }: { value: number }) {
  return (
    <div className="flex min-w-[90px] items-center gap-2" title={`${value}% done`}>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary" style={{ width: `${value}%` }} />
      </div>
      <span className="w-8 text-right text-xs text-muted-foreground tabular-nums">{value}%</span>
    </div>
  );
}

/** Overlapping initials for the people on a task, with their names on hover. */
export function People({
  people,
  max = 3,
}: {
  people: { userId: string; name: string }[];
  max?: number;
}) {
  if (people.length === 0)
    return <span className="text-xs whitespace-nowrap text-muted-foreground">Nobody yet</span>;
  const shown = people.slice(0, max);
  return (
    <span className="flex items-center" title={people.map((p) => p.name).join(", ")}>
      {shown.map((p) => (
        <span
          key={p.userId}
          className="-ml-1.5 flex size-7 items-center justify-center rounded-full bg-secondary text-[10px] font-bold text-secondary-foreground ring-2 ring-card first:ml-0"
        >
          {initials(p.name)}
        </span>
      ))}
      {people.length > max && (
        <span className="-ml-1.5 flex size-7 items-center justify-center rounded-full bg-muted text-[10px] font-bold ring-2 ring-card">
          +{people.length - max}
        </span>
      )}
      <span className="sr-only">{people.map((p) => p.name).join(", ")}</span>
    </span>
  );
}
