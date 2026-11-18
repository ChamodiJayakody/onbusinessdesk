import { getHomeSummary, type HomeTask } from "@obd/application";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { todayIn } from "@/lib/labels";
import { roleLabel } from "@/lib/roles";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

function Stat({
  label,
  value,
  href,
  alert,
}: {
  label: string;
  value: number | string;
  href?: string;
  alert?: boolean;
}) {
  const body = (
    <div className="rounded-xl border bg-card p-4 shadow-sm">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${alert ? "text-destructive" : ""}`}>
        {value}
      </p>
    </div>
  );
  return href ? (
    <Link href={href} className="hover:opacity-80">
      {body}
    </Link>
  ) : (
    body
  );
}

function TaskLine({
  task,
  today,
  showAssignee,
}: {
  task: HomeTask;
  today: string;
  showAssignee?: boolean;
}) {
  const late = Boolean(task.dueDate && task.dueDate < today);
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <span>
        <span className="font-medium">{task.title}</span>
        <span className="text-muted-foreground">
          {" · "}
          <Link href={`/dashboard/projects/${task.projectId}`} className="hover:underline">
            {task.projectName}
          </Link>
          {showAssignee && ` · ${task.assigneeName ?? "Unassigned"}`}
        </span>
      </span>
      {task.dueDate && (
        <span className={late ? "font-medium text-destructive" : "text-muted-foreground"}>
          {late ? `overdue since ${task.dueDate}` : `due ${task.dueDate}`}
        </span>
      )}
    </li>
  );
}

export default async function HomePage() {
  const { actor, org } = await requireActiveOrg();
  const today = todayIn();
  const s = await getHomeSummary(getDb(), actor, org.id, today);

  return (
    <div className="grid max-w-4xl gap-6">
      <div>
        <h1 className="text-2xl font-semibold">{org.name}</h1>
        <p className="text-sm text-muted-foreground">
          {roleLabel(org.roleKey)} · {today}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {s.myTasks && (
          <Stat label="My open tasks" value={s.myTasks.open} href="/dashboard/my-work" />
        )}
        {s.myTasks && (
          <Stat
            label="My overdue tasks"
            value={s.myTasks.overdue}
            href="/dashboard/my-work"
            alert={s.myTasks.overdue > 0}
          />
        )}
        {s.projects && (
          <Stat label="Active projects" value={s.projects.active} href="/dashboard/projects" />
        )}
        {s.overdueTasks && (
          <Stat
            label="Overdue tasks in projects"
            value={s.overdueTasks.count}
            alert={s.overdueTasks.count > 0}
          />
        )}
        {s.unassignedTasks !== null && <Stat label="Unassigned tasks" value={s.unassignedTasks} />}
        {s.clients !== null && (
          <Stat label="Clients & suppliers" value={s.clients} href="/dashboard/clients" />
        )}
        {s.team && (
          <Stat
            label="Seats used"
            value={`${s.team.seatsUsed} / ${s.team.seatLimit}`}
            href="/dashboard/members"
          />
        )}
      </div>

      {s.myTasks && (
        <Card>
          <CardHeader>
            <CardTitle>My next tasks</CardTitle>
            <CardDescription>Overdue and due in the next 7 days</CardDescription>
          </CardHeader>
          <CardContent>
            {s.myTasks.upcoming.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing due this week.</p>
            ) : (
              <ul className="divide-y text-sm">
                {s.myTasks.upcoming.map((t) => (
                  <TaskLine key={t.id} task={t} today={today} />
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      {s.overdueTasks && s.overdueTasks.count > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Needs attention</CardTitle>
            <CardDescription>
              {s.overdueTasks.count} overdue {s.overdueTasks.count === 1 ? "task" : "tasks"} in
              projects you can see
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {s.overdueTasks.items.map((t) => (
                <TaskLine key={t.id} task={t} today={today} showAssignee />
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {s.projects && (
        <Card>
          <CardHeader>
            <CardTitle>Projects due soon</CardTitle>
            <CardDescription>Overdue and due in the next 14 days</CardDescription>
          </CardHeader>
          <CardContent>
            {s.projects.dueSoon.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No project deadlines in the next two weeks.
              </p>
            ) : (
              <ul className="divide-y text-sm">
                {s.projects.dueSoon.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      <Link
                        href={`/dashboard/projects/${p.id}`}
                        className="font-medium hover:underline"
                      >
                        {p.name}
                      </Link>
                      {p.clientName && (
                        <span className="text-muted-foreground"> · {p.clientName}</span>
                      )}
                    </span>
                    <span
                      className={
                        p.overdue ? "font-medium text-destructive" : "text-muted-foreground"
                      }
                    >
                      {p.overdue ? `overdue since ${p.dueDate}` : `due ${p.dueDate}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
