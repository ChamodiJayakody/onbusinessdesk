import type { TaskRow } from "@obd/application";
import { formatEstimate, taskKey } from "@obd/domain";
import { CalendarDays, Clock, MessageSquare } from "lucide-react";
import Link from "next/link";
import { isOverdue } from "@/lib/labels";
import type { ListView } from "@/lib/list-view";
import { cn } from "@/lib/utils";
import { People, TaskPriority, TaskProgress, TaskStatus, TaskTag } from "./task-bits";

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
}: {
  tasks: TaskRow[];
  view: ListView;
  today: string;
  showProject?: boolean;
}) {
  const href = (t: TaskRow) => `/dashboard/tasks/${t.id}`;
  if (view === "cards") {
    return (
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {tasks.map((t) => (
          <li key={t.id}>
            <Link
              href={href(t)}
              className="grid h-full content-start gap-3 rounded-lg border bg-card p-4 transition-colors hover:border-primary/50"
            >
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
              <TaskProgress value={t.progress} />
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
  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full text-sm">
        <thead className="bg-muted/60 text-left text-xs whitespace-nowrap text-muted-foreground">
          <tr>
            <th className="px-3 py-2.5 font-semibold">ID</th>
            <th className="px-3 py-2.5 font-semibold">Task</th>
            {showProject && <th className="px-3 py-2.5 font-semibold">Project</th>}
            <th className="px-3 py-2.5 font-semibold">Status</th>
            <th className="px-3 py-2.5 font-semibold">Priority</th>
            <th className="px-3 py-2.5 font-semibold">Tag</th>
            <th className="px-3 py-2.5 font-semibold">Assignees</th>
            <th className="px-3 py-2.5 font-semibold">Reporter</th>
            <th className="px-3 py-2.5 font-semibold">Progress</th>
            <th className="px-3 py-2.5 font-semibold" title="Time logged / estimate">
              Time
            </th>
            <th className="px-3 py-2.5 font-semibold">Created</th>
            <th className="px-3 py-2.5 font-semibold">Due</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {tasks.map((t) => (
            <tr key={t.id} className="hover:bg-muted/40">
              <td className="px-3 py-2.5 font-mono text-xs whitespace-nowrap text-muted-foreground">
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
              </td>
              {showProject && (
                <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">
                  <Link href={`/dashboard/projects/${t.projectId}`} className="hover:underline">
                    {t.projectName}
                  </Link>
                </td>
              )}
              <td className="px-3 py-2.5">
                <TaskStatus status={t.status} />
              </td>
              <td className="px-3 py-2.5">
                <TaskPriority priority={t.priority} />
              </td>
              <td className="px-3 py-2.5">
                <TaskTag tag={t.tag} />
              </td>
              <td className="px-3 py-2.5">
                <People people={t.assignees} />
              </td>
              <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">
                {t.reporter?.name ?? "—"}
              </td>
              <td className="px-3 py-2.5">
                <TaskProgress value={t.progress} />
              </td>
              <td className="px-3 py-2.5">
                <SpentTime task={t} />
              </td>
              <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground tabular-nums">
                {shortDate(t.createdAt)}
              </td>
              <td className="px-3 py-2.5">
                <Due task={t} today={today} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
