import { listMyTasks } from "@obd/application";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isOverdue, taskStatusLabel, todayIn } from "@/lib/labels";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { setTaskStatusAction } from "../projects/task-actions";
import { PageHeader } from "@/components/page-header";

export default async function MyWorkPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  if (!access.permissions["project.task.read"]) notFound();
  const { error } = await searchParams;
  const tasks = await listMyTasks(getDb(), actor, org.id);
  const today = todayIn();
  const overdue = tasks.filter((t) => isOverdue(t.dueDate, t.status, today)).length;
  const canUpdate = Boolean(access.permissions["project.task.update"]);

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6">
      <PageHeader title={"My work"} />
      <FormError message={error} />
      <Card>
        <CardHeader>
          <CardTitle>Tasks assigned to me</CardTitle>
          <CardDescription>
            {tasks.length} open{overdue > 0 && ` · ${overdue} overdue`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {tasks.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing assigned to you right now.</p>
          ) : (
            <ul className="divide-y text-sm">
              {tasks.map((t) => {
                const late = isOverdue(t.dueDate, t.status, today);
                const next = t.status === "todo" ? "in_progress" : "done";
                return (
                  <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <span>
                      <span className="font-medium">{t.title}</span>
                      <span className="text-muted-foreground">
                        {" "}
                        ·{" "}
                        <Link
                          href={`/dashboard/projects/${t.projectId}`}
                          className="hover:underline"
                        >
                          {t.projectName}
                        </Link>{" "}
                        · {taskStatusLabel(t.status)}
                      </span>
                      {t.dueDate && (
                        <span
                          className={
                            late ? "font-medium text-destructive" : "text-muted-foreground"
                          }
                        >
                          {" "}
                          · due {t.dueDate}
                          {late && " (overdue)"}
                        </span>
                      )}
                    </span>
                    {canUpdate && (
                      <form action={setTaskStatusAction}>
                        <input type="hidden" name="from" value="my-work" />
                        <input type="hidden" name="taskId" value={t.id} />
                        <input type="hidden" name="status" value={next} />
                        <Button size="sm" variant={next === "done" ? "default" : "outline"}>
                          {next === "done" ? "Mark done" : "Start"}
                        </Button>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
