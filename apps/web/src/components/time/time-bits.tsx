import type { TimeEntryRow } from "@obd/application";
import { formatEstimate } from "@obd/domain";
import { Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import {
  deleteTimeEntryAction,
  logTimeAction,
  updateTimeEntryAction,
} from "@/app/dashboard/time/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectClass } from "@/lib/labels";
import { cn } from "@/lib/utils";

export const dayLabel = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

/** "Spent 1h 20m of 3h" with a bar that turns red past the estimate. */
export function SpentBar({ spent, estimate }: { spent: number; estimate: number | null }) {
  const pct = estimate ? Math.min(100, Math.round((spent / estimate) * 100)) : 0;
  const over = estimate !== null && spent > estimate;
  return (
    <div className="grid gap-1.5">
      <p className="text-sm">
        <span className={cn("text-lg font-bold tabular-nums", over && "text-destructive")}>
          {spent ? formatEstimate(spent) : "0m"}
        </span>
        <span className="text-muted-foreground">
          {estimate !== null ? ` logged of ${formatEstimate(estimate)} estimated` : " logged"}
          {over && ` · ${formatEstimate(spent - estimate!)} over`}
        </span>
      </p>
      {estimate !== null && (
        <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div
            className={cn("h-full rounded-full", over ? "bg-destructive" : "bg-primary")}
            style={{ width: `${pct}%` }}
          />
        </div>
      )}
    </div>
  );
}

/** The fields of a time entry: date, how long, note, billable. */
function EntryFields({
  idPrefix,
  today,
  value,
  showBillable,
}: {
  idPrefix: string;
  today: string;
  value?: Pick<TimeEntryRow, "date" | "minutes" | "note" | "billable">;
  /** Only projects charged by the hour have billable time. */
  showBillable: boolean;
}) {
  return (
    <>
      <div className="grid gap-1.5">
        <Label htmlFor={`${idPrefix}-date`}>Date</Label>
        <Input
          id={`${idPrefix}-date`}
          name="date"
          type="date"
          max={today}
          defaultValue={value?.date ?? today}
          required
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${idPrefix}-duration`}>How long</Label>
        <Input
          id={`${idPrefix}-duration`}
          name="duration"
          placeholder="1h 30m"
          defaultValue={value?.minutes ? formatEstimate(value.minutes) : ""}
          required
        />
      </div>
      <div className="grid gap-1.5 sm:col-span-2">
        <Label htmlFor={`${idPrefix}-note`}>What you did (optional)</Label>
        <Input
          id={`${idPrefix}-note`}
          name="note"
          maxLength={500}
          defaultValue={value?.note ?? ""}
          placeholder="e.g. Fixed the contact form"
        />
      </div>
      {showBillable && (
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input
            type="checkbox"
            name="billable"
            defaultChecked={value?.billable ?? true}
            className="size-4 accent-primary"
          />
          Billable (can be invoiced to the client)
        </label>
      )}
    </>
  );
}

/** "Log time" form. With `tasks` it shows a task picker; otherwise it logs on `taskId`. */
export function LogTimeForm({
  back,
  today,
  taskId,
  tasks,
  showBillable = true,
}: {
  back: string;
  today: string;
  taskId?: string;
  tasks?: { id: string; label: string }[];
  showBillable?: boolean;
}) {
  return (
    <form action={logTimeAction} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="back" value={back} />
      {taskId ? (
        <input type="hidden" name="taskId" value={taskId} />
      ) : (
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="log-task">Task</Label>
          <select id="log-task" name="taskId" required className={selectClass} defaultValue="">
            <option value="" disabled>
              Choose a task
            </option>
            {tasks?.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      )}
      <EntryFields idPrefix="log" today={today} showBillable={showBillable} />
      <div className="sm:col-span-2">
        <Button type="submit" size="sm">
          Log time
        </Button>
      </div>
    </form>
  );
}

/** Time entries as rows. My own unbilled entries can be changed or deleted. */
export function TimeEntryList({
  entries,
  back,
  today,
  showTask = true,
  showPerson = true,
  showDate = true,
  showBillable = true,
}: {
  entries: TimeEntryRow[];
  back: string;
  today: string;
  showTask?: boolean;
  showPerson?: boolean;
  showDate?: boolean;
  /** Show "Not billable" tags and the billable choice (businesses that charge by the hour). */
  showBillable?: boolean;
}) {
  if (entries.length === 0)
    return <p className="text-sm text-muted-foreground">No time logged yet.</p>;
  return (
    <ul className="divide-y rounded-lg border bg-card">
      {entries.map((e) => (
        <li key={e.id} className="grid gap-2 px-3 py-2.5 text-sm">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span
              className={cn(
                "w-16 shrink-0 font-semibold tabular-nums",
                e.minutes === null && "text-[#16a34a]",
              )}
            >
              {e.minutes === null ? "Running" : formatEstimate(e.minutes)}
            </span>
            {showDate && (
              <span className="w-24 shrink-0 text-muted-foreground">{dayLabel(e.date)}</span>
            )}
            <span className="min-w-0 flex-1">
              {showTask && (
                <span className="block truncate font-medium">
                  {e.taskId ? (
                    <Link href={`/dashboard/tasks/${e.taskId}`} className="hover:underline">
                      {e.taskKey} {e.taskTitle}
                    </Link>
                  ) : (
                    "Deleted task"
                  )}
                  <span className="font-normal text-muted-foreground"> · {e.projectName}</span>
                </span>
              )}
              {e.note && <span className="block text-muted-foreground">{e.note}</span>}
            </span>
            {showPerson && <span className="text-muted-foreground">{e.person.name}</span>}
            <span className="flex items-center gap-1.5 text-xs">
              {showBillable && !e.billable && (
                <span className="rounded bg-muted px-1.5 py-0.5 text-muted-foreground">
                  Not billable
                </span>
              )}
              {e.billed && (
                <span className="rounded bg-[#e2f5ea] px-1.5 py-0.5 font-semibold text-[#13703f]">
                  Billed
                </span>
              )}
            </span>
            {e.canEdit && (
              <span className="flex items-center gap-1">
                <details className="group">
                  <summary
                    className="flex size-7 cursor-pointer list-none items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label="Change"
                    title="Change"
                  >
                    <Pencil className="size-3.5" aria-hidden />
                  </summary>
                  <form
                    action={updateTimeEntryAction}
                    className="absolute right-4 z-10 mt-1 grid w-[min(92vw,26rem)] gap-3 rounded-lg border bg-card p-3 shadow-lg sm:grid-cols-2"
                  >
                    <input type="hidden" name="id" value={e.id} />
                    <input type="hidden" name="back" value={back} />
                    <EntryFields
                      idPrefix={`e-${e.id}`}
                      today={today}
                      value={e}
                      showBillable={showBillable}
                    />
                    <div className="sm:col-span-2">
                      <Button type="submit" size="sm">
                        Save
                      </Button>
                    </div>
                  </form>
                </details>
                <form action={deleteTimeEntryAction}>
                  <input type="hidden" name="id" value={e.id} />
                  <input type="hidden" name="back" value={back} />
                  <button
                    type="submit"
                    className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive"
                    aria-label="Delete"
                    title="Delete"
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                  </button>
                </form>
              </span>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** A green "done" line after a change (?message=). */
export function Notice({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p
      role="status"
      className="rounded-md bg-[#e2f5ea] px-3 py-2 text-sm font-semibold text-[#13703f]"
    >
      {message}
    </p>
  );
}
