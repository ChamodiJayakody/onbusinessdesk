import type { ProjectTasks, TaskRow } from "@obd/application";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  fieldClass,
  isOverdue,
  selectClass,
  TASK_STATUS_LABELS,
  taskStatusLabel,
} from "@/lib/labels";
import {
  createTaskAction,
  deleteTaskAction,
  setTaskStatusAction,
  updateTaskAction,
} from "./task-actions";

type Person = { userId: string; name: string };

/** Title, assignee, due date and notes: shared by "add task" and "edit task". */
function TaskFields({ id, task, people }: { id: string; task?: TaskRow; people: Person[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor={`${id}-title`}>Task</Label>
        <Input
          id={`${id}-title`}
          name="title"
          defaultValue={task?.title}
          required
          minLength={2}
          maxLength={200}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-assignee`}>Assigned to</Label>
        <select
          id={`${id}-assignee`}
          name="assigneeId"
          defaultValue={task?.assigneeId ?? ""}
          className={selectClass}
        >
          <option value="">Nobody yet</option>
          {people.map((p) => (
            <option key={p.userId} value={p.userId}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-due`}>Due date (optional)</Label>
        <Input id={`${id}-due`} name="dueDate" type="date" defaultValue={task?.dueDate ?? ""} />
      </div>
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor={`${id}-notes`}>Notes (optional)</Label>
        <textarea
          id={`${id}-notes`}
          name="description"
          rows={2}
          defaultValue={task?.description ?? ""}
          maxLength={4000}
          className={fieldClass}
        />
      </div>
    </div>
  );
}

export function TaskList({
  projectId,
  data,
  members,
  actorId,
}: {
  projectId: string;
  data: ProjectTasks;
  members: Person[];
  actorId: string;
}) {
  if (!data.can.read) return null;

  // Without the "assign" permission you may only pick yourself (or leave the current person).
  const peopleFor = (task?: TaskRow) =>
    data.can.assign
      ? members
      : members.filter((m) => m.userId === actorId || m.userId === task?.assigneeId);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Tasks</CardTitle>
        <CardDescription>
          {data.tasks.filter((t) => t.status !== "done").length} open · {data.tasks.length} in total
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {data.tasks.length === 0 && <p className="text-sm text-muted-foreground">No tasks yet.</p>}
        <ul className="divide-y text-sm">
          {data.tasks.map((t) => (
            <li key={t.id} className="grid gap-2 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={
                    t.status === "done" ? "text-muted-foreground line-through" : "font-medium"
                  }
                >
                  {t.title}
                </span>
                <span className="flex flex-wrap items-center gap-2 text-muted-foreground">
                  {t.assigneeName ?? "Unassigned"}
                  {t.dueDate && (
                    <span
                      className={
                        isOverdue(t.dueDate, t.status) ? "font-medium text-destructive" : ""
                      }
                    >
                      · due {t.dueDate}
                      {isOverdue(t.dueDate, t.status) && " (overdue)"}
                    </span>
                  )}
                  {t.canUpdate ? (
                    <form action={setTaskStatusAction} className="flex items-center gap-1">
                      <input type="hidden" name="projectId" value={projectId} />
                      <input type="hidden" name="taskId" value={t.id} />
                      <select
                        name="status"
                        defaultValue={t.status}
                        aria-label="Status"
                        className="h-8 rounded-md border bg-background px-2 text-sm text-foreground"
                      >
                        {Object.entries(TASK_STATUS_LABELS).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                      <Button size="sm" variant="outline">
                        Set
                      </Button>
                    </form>
                  ) : (
                    <span>· {taskStatusLabel(t.status)}</span>
                  )}
                </span>
              </div>
              {t.description && (
                <p className="whitespace-pre-wrap text-muted-foreground">{t.description}</p>
              )}
              {t.canUpdate && (
                <details>
                  <summary className="cursor-pointer text-xs text-muted-foreground">
                    Edit task
                  </summary>
                  <div className="mt-2 grid gap-3 rounded-md bg-muted/40 p-3">
                    <form action={updateTaskAction} className="grid gap-3">
                      <input type="hidden" name="projectId" value={projectId} />
                      <input type="hidden" name="taskId" value={t.id} />
                      <input type="hidden" name="status" value={t.status} />
                      <TaskFields id={t.id} task={t} people={peopleFor(t)} />
                      <Button size="sm" className="w-fit">
                        Save task
                      </Button>
                    </form>
                    {t.canDelete && (
                      <form action={deleteTaskAction}>
                        <input type="hidden" name="projectId" value={projectId} />
                        <input type="hidden" name="taskId" value={t.id} />
                        <Button size="sm" variant="destructive">
                          Delete task
                        </Button>
                      </form>
                    )}
                  </div>
                </details>
              )}
            </li>
          ))}
        </ul>
        {data.can.create && (
          <form action={createTaskAction} className="grid gap-3 border-t pt-4">
            <input type="hidden" name="projectId" value={projectId} />
            <p className="font-medium">Add a task</p>
            <TaskFields id="new" people={peopleFor()} />
            <Button className="w-fit">Add task</Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
