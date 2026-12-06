import { AppError, getTask, getTaskTime } from "@obd/application";
import { taskKey } from "@obd/domain";
import { notFound } from "next/navigation";
import {
  addCommentAction,
  deleteTaskAction,
  updateTaskAction,
} from "@/app/dashboard/projects/task-actions";
import { FormError } from "@/components/form-error";
import { BackLink, PageHeader } from "@/components/page-header";
import {
  People,
  TaskPriority,
  TaskProgress,
  TaskStatus,
  TaskTag,
} from "@/components/tasks/task-bits";
import { TaskFields } from "@/components/tasks/task-form";
import { TaskTimeCard } from "@/components/time/task-time";
import { Notice } from "@/components/time/time-bits";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { initials } from "@/lib/initials";
import { fieldClass } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

const when = (d: Date) =>
  d.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Colombo",
  });

export default async function TaskPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; saved?: string; message?: string }>;
}) {
  const { actor, org } = await requireActiveOrg();
  const { id } = await params;
  const { error, saved, message } = await searchParams;
  const db = getDb();
  const [task, time] = await Promise.all([
    getTask(db, actor, org.id, id),
    getTaskTime(db, actor, org.id, id),
  ]).catch((e) => {
    if (e instanceof AppError) notFound();
    throw e;
  });

  return (
    <div className="grid w-full max-w-5xl gap-4">
      <BackLink href="/dashboard/tasks">Tasks</BackLink>
      <PageHeader eyebrow={`${taskKey(task.number)} · ${task.projectName}`} title={task.title} />
      <FormError message={error} />
      <Notice message={message} />
      {saved && (
        <p
          role="status"
          className="rounded-md bg-[#e2f5ea] px-3 py-2 text-sm font-semibold text-[#13703f]"
        >
          Saved.
        </p>
      )}

      {/* summary strip */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-lg border bg-card px-4 py-3 text-sm">
        <TaskStatus status={task.status} />
        <TaskPriority priority={task.priority} />
        <TaskTag tag={task.tag} />
        <div className="w-40">
          <TaskProgress value={task.progress} />
        </div>
        <People people={task.assignees} max={5} />
        <span className="text-muted-foreground">
          Created {when(task.createdAt)}
          {task.createdBy && ` by ${task.createdBy.name}`}
        </span>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{task.canUpdate ? "Edit task" : "Details"}</CardTitle>
        </CardHeader>
        <CardContent>
          {task.canUpdate ? (
            <form action={updateTaskAction} className="grid gap-6">
              <input type="hidden" name="taskId" value={task.id} />
              <TaskFields
                projectId={task.projectId}
                people={task.projectPeople}
                otherPeople={task.otherPeople}
                canAssign={task.canAssign}
                meId={actor.userId}
                value={{
                  title: task.title,
                  description: task.description,
                  status: task.status,
                  priority: task.priority,
                  tag: task.tag,
                  progress: task.progress,
                  estimateMinutes: task.estimateMinutes,
                  dueDate: task.dueDate,
                  reporterId: task.reporter?.userId ?? null,
                  assigneeIds: task.assignees.map((a) => a.userId),
                }}
              />
              <div className="flex flex-wrap items-center gap-2 border-t pt-4">
                <Button type="submit">Save changes</Button>
              </div>
            </form>
          ) : (
            <p className="text-sm whitespace-pre-wrap">{task.description ?? "No description."}</p>
          )}
          {task.canDelete && (
            <form action={deleteTaskAction} className="mt-4 border-t pt-4">
              <input type="hidden" name="taskId" value={task.id} />
              <Button type="submit" variant="outline" size="sm">
                Delete task
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      <TaskTimeCard taskId={task.id} time={time} />

      <Card id="comments">
        <CardHeader>
          <CardTitle>Comments ({task.comments.length})</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          {task.comments.length === 0 && (
            <p className="text-sm text-muted-foreground">No comments yet.</p>
          )}
          <ul className="grid gap-3">
            {task.comments.map((c) => (
              <li key={c.id} className="flex gap-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-[11px] font-bold text-secondary-foreground">
                  {initials(c.author?.name ?? "?")}
                </span>
                <div className="min-w-0 flex-1 rounded-lg bg-muted/60 px-3 py-2">
                  <p className="text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">
                      {c.author?.name ?? "Former member"}
                    </span>{" "}
                    · {when(c.createdAt)}
                  </p>
                  <p className="mt-1 text-sm whitespace-pre-wrap">{c.body}</p>
                </div>
              </li>
            ))}
          </ul>
          <form action={addCommentAction} className="grid gap-2">
            <input type="hidden" name="taskId" value={task.id} />
            <label htmlFor="body" className="sr-only">
              Add a comment
            </label>
            <textarea
              id="body"
              name="body"
              required
              maxLength={4000}
              rows={3}
              placeholder="Write a comment…"
              className={cn(fieldClass, "py-2")}
            />
            <Button type="submit" size="sm" className="w-fit">
              Comment
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
