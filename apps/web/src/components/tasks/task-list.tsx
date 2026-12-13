import type { TaskRow } from "@obd/application";
import { formatEstimate, taskKey } from "@obd/domain";
import { CalendarDays, Clock, ListTree, MessageSquare, Play, Square } from "lucide-react";
import Link from "next/link";
import { startTimerAction, stopTimerAction } from "@/app/dashboard/time/actions";
import { isOverdue } from "@/lib/labels";
import type { ListView } from "@/lib/list-view";
import { cn } from "@/lib/utils";
import { ColorStrip } from "../projects/color-strip";
import { People, TaskPriority, TaskStatus, TaskTag } from "./task-bits";

const shortDate = (d: Date | string) =>
  new Date(typeof d === "string" ? `${d}T00:00:00Z` : d).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: typeof d === "string" ? "UTC" : "Asia/Colombo",
  });

function Due({ task, today }: { task: TaskRow; today: string }) {
  if (!task.dueDate) return <span className="text-muted-foreground">—</span>;
  const late = isOverdue(task.dueDate, task.status, today);
  return (
    <span
      className={cn("whitespace-nowrap tabular-nums", late && "font-semibold text-destructive")}
    >
      {shortDate(task.dueDate)}
      {late && " · late"}
    </span>
  );
}

/** Time logged against the estimate: "1h 20m / 3h", red when over. */
export function SpentTime({ task }: { task: Pick<TaskRow, "spentMinutes" | "estimateMinutes"> }) {
  if (!task.spentMinutes && task.estimateMinutes === null)
    return <span className="text-muted-foreground">—</span>;
  const over = task.estimateMinutes !== null && task.spentMinutes > task.estimateMinutes;
  return (
    <span className="whitespace-nowrap tabular-nums">
      <span className={cn(over && "font-semibold text-destructive")}>
        {task.spentMinutes ? formatEstimate(task.spentMinutes) : "0m"}
      </span>
      {task.estimateMinutes !== null && (
        <span className="text-muted-foreground"> / {formatEstimate(task.estimateMinutes)}</span>
      )}
    </span>
  );
}

/** Tasks as a table (every field in its column) or as cards. Each opens its own page. */
export function TaskList({
  tasks,
  view,
  today,
  showProject = true,
  runningTaskId = null,
  back,
  list = "tasks",
}: {
  tasks: TaskRow[];
  view: ListView;
  today: string;
  showProject?: boolean;
  /** The task my timer is running on, if any (shows Stop on that row). */
  runningTaskId?: string | null;
  /** Where the timer buttons return to. Without it, no timer column. */
  back?: string;
  /** Which column choice applies (see ColumnChooser). */
  list?: string;
}) {
  const href = (t: TaskRow) => `/dashboard/tasks/${t.id}`;
  if (view === "cards") {
    return (
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {tasks.map((t) => (
          <li key={t.id}>
            <Link
              href={href(t)}
              className="relative grid h-full content-start gap-3 overflow-hidden rounded-lg border bg-card p-4 pl-5 transition-colors hover:border-primary/50"
            >
              <ColorStrip color={t.projectColor} className="inset-y-0 w-1.5 rounded-none" />
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-muted-foreground">
                  {taskKey(t.number)}
                </span>
                <span className="flex items-center gap-2">
                  <TaskTag tag={t.tag} empty={null} />
                  <TaskStatus status={t.status} />
                </span>
              </div>
              <div>
                <p className="font-bold">{t.title}</p>
                {showProject && <p className="text-sm text-muted-foreground">{t.projectName}</p>}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <People people={t.assignees} />
                <span className="flex items-center gap-3">
                  <TaskPriority priority={t.priority} />
                  {(t.spentMinutes > 0 || t.estimateMinutes !== null) && (
                    <span className="flex items-center gap-1" title="Time logged / estimate">
                      <Clock className="size-3.5" aria-hidden /> <SpentTime task={t} />
                    </span>
                  )}
                  <span className="flex items-center gap-1">
                    <CalendarDays className="size-3.5" aria-hidden /> <Due task={t} today={today} />
                  </span>
                  {t.commentCount > 0 && (
                    <span className="flex items-center gap-1">
                      <MessageSquare className="size-3.5" aria-hidden /> {t.commentCount}
                    </span>
                  )}
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    );
  }
  const th = "px-3 py-2.5 font-semibold";
  return (
    <div data-cols={list} className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full text-sm">
        <thead className="bg-muted/60 text-left text-xs whitespace-nowrap text-muted-foreground">
          <tr>
            {back && (
              <th data-col="timer" className="w-10 px-2 py-2.5">
                <span className="sr-only">Timer</span>
              </th>
            )}
            <th className={th}>ID</th>
            <th className={th}>Task</th>
            {showProject && (
              <th data-col="project" className={th}>
                Project
              </th>
            )}
            <th data-col="status" className={th}>
              Status
            </th>
            <th data-col="priority" className={th}>
              Priority
            </th>
            <th data-col="tag" className={th}>
              Tag
            </th>
            <th data-col="assignees" className={th}>
              Assignees
            </th>
            <th data-col="reporter" className={th}>
              Reporter
            </th>
            <th data-col="time" className={th} title="Time logged / estimate">
              Time
            </th>
            <th data-col="created" className={th}>
              Created
            </th>
            <th data-col="due" className={th}>
              Due
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {tasks.map((t) => (
            <tr
              key={t.id}
              className={cn("hover:bg-muted/40", runningTaskId === t.id && "bg-primary/5")}
            >
              {back && (
                <td data-col="timer" className="px-2 py-1.5">
                  {(runningTaskId === t.id || (t.canUpdate && t.status !== "done")) && (
                    <RowTimer taskId={t.id} running={runningTaskId === t.id} back={back} />
                  )}
                </td>
              )}
              <td className="relative px-3 py-2.5 font-mono text-xs whitespace-nowrap text-muted-foreground">
                <ColorStrip color={t.projectColor} title={t.projectName} />
                {taskKey(t.number)}
              </td>
              <td className="min-w-[240px] px-3 py-2.5">
                <Link href={href(t)} className="font-semibold hover:underline">
                  {t.title}
                </Link>
                {t.commentCount > 0 && (
                  <span className="ml-2 inline-flex items-center gap-0.5 text-xs text-muted-foreground">
                    <MessageSquare className="size-3" aria-hidden /> {t.commentCount}
                  </span>
                )}
                {t.subtaskCount > 0 && (
                  <span
                    className="ml-2 inline-flex items-center gap-0.5 text-xs text-muted-foreground"
                    title="Sub-tasks done"
                  >
                    <ListTree className="size-3" aria-hidden /> {t.subtaskDone}/{t.subtaskCount}
                  </span>
                )}
                {t.parentNumber && (
                  <span className="block text-xs text-muted-foreground">
                    Sub-task of {taskKey(t.parentNumber)}
                  </span>
                )}
              </td>
              {showProject && (
                <td
                  data-col="project"
                  className="px-3 py-2.5 whitespace-nowrap text-muted-foreground"
                >
                  <Link href={`/dashboard/projects/${t.projectId}`} className="hover:underline">
                    {t.projectName}
                  </Link>
                </td>
              )}
              <td data-col="status" className="px-3 py-2.5">
                <TaskStatus status={t.status} />
              </td>
              <td data-col="priority" className="px-3 py-2.5">
                <TaskPriority priority={t.priority} />
              </td>
              <td data-col="tag" className="px-3 py-2.5">
                <TaskTag tag={t.tag} />
              </td>
              <td data-col="assignees" className="px-3 py-2.5">
                <People people={t.assignees} />
              </td>
              <td
                data-col="reporter"
                className="px-3 py-2.5 whitespace-nowrap text-muted-foreground"
              >
                {t.reporter?.name ?? "—"}
              </td>
              <td data-col="time" className="px-3 py-2.5">
                <SpentTime task={t} />
              </td>
              <td
                data-col="created"
                className="px-3 py-2.5 whitespace-nowrap text-muted-foreground tabular-nums"
              >
                {shortDate(t.createdAt)}
              </td>
              <td data-col="due" className="px-3 py-2.5">
                <Due task={t} today={today} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Start or stop my timer on this task without leaving the list. */
function RowTimer({ taskId, running, back }: { taskId: string; running: boolean; back: string }) {
  return running ? (
    <form action={stopTimerAction}>
      <input type="hidden" name="back" value={back} />
      <button
        type="submit"
        title="Stop timer"
        aria-label="Stop timer"
        className="flex size-7 items-center justify-center rounded-full bg-destructive text-white shadow-sm hover:brightness-95"
      >
        <Square className="size-3 fill-current" aria-hidden />
      </button>
    </form>
  ) : (
    <form action={startTimerAction}>
      <input type="hidden" name="taskId" value={taskId} />
      <input type="hidden" name="back" value={back} />
      <button
        type="submit"
        title="Start timer"
        aria-label="Start timer"
        className="flex size-7 items-center justify-center rounded-full border bg-card text-primary hover:bg-primary hover:text-primary-foreground"
      >
        <Play className="size-3 fill-current" aria-hidden />
      </button>
    </form>
  );
}
