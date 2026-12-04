import { listTaskProjects, listTasks, type TaskFilter } from "@obd/application";
import { taskKey } from "@obd/domain";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createTaskAction } from "@/app/dashboard/projects/task-actions";
import { FormError } from "@/components/form-error";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/section/empty-state";
import { ListToolbar, matches } from "@/components/section/list-toolbar";
import { SectionTabs, type SectionTab } from "@/components/section/section-tabs";
import { TaskFields } from "@/components/tasks/task-form";
import { TaskList } from "@/components/tasks/task-list";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { selectClass, TASK_STATUS_LABELS, todayIn } from "@/lib/labels";
import { getDb } from "@/server/db";
import { listView } from "@/server/list-view";
import { requireActiveOrg } from "@/server/session";

const TABS = ["mine", "open", "done", "new"] as const;
type Tab = (typeof TABS)[number];

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    q?: string;
    view?: string;
    error?: string;
    project?: string;
    status?: string;
  }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  if (!access.permissions["project.task.read"]) notFound();
  const sp = await searchParams;
  const db = getDb();
  const canCreate = Boolean(access.permissions["project.task.create"]);
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : "mine";
  const view = await listView(sp.view);
  const today = todayIn();

  if (tab === "new") {
    if (!canCreate) notFound();
    const projects = await listTaskProjects(db, actor, org.id);
    const first = projects.find((p) => p.id === sp.project);
    const ordered = first ? [first, ...projects.filter((p) => p !== first)] : projects;
    return (
      <div className="grid w-full gap-4">
        <PageHeader eyebrow="Operations" title="Tasks" />
        <SectionTabs tabs={tabsFor(canCreate)} active="new" />
        <FormError message={sp.error} />
        {projects.length === 0 ? (
          <EmptyState
            title="No project to add tasks to"
            text="Tasks live inside projects. Create a project, or ask to be added to one."
            action={
              access.permissions["project.project.create"]
                ? { label: "New project", href: "/dashboard/projects?tab=new" }
                : undefined
            }
          />
        ) : (
          <Card className="max-w-5xl">
            <CardContent className="pt-6">
              <form action={createTaskAction} className="grid gap-6">
                <TaskFields projects={ordered} meId={actor.userId} />
                <div className="flex gap-2 border-t pt-4">
                  <Button type="submit">Create task</Button>
                  <Button asChild variant="outline">
                    <Link href="/dashboard/tasks">Cancel</Link>
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}
      </div>
    );
  }

  // all three lists load together, so each tab can show its count
  const [mine, open, done] = await Promise.all(
    (["mine", "open", "done"] as TaskFilter[]).map((f) => listTasks(db, actor, org.id, f)),
  );
  const lists = { mine: mine!, open: open!, done: done! };
  const status = sp.status && sp.status in TASK_STATUS_LABELS ? sp.status : undefined;
  const shown = lists[tab].filter(
    (t) =>
      (!status || t.status === status) &&
      matches(
        sp.q,
        t.title,
        t.projectName,
        taskKey(t.number),
        t.reporter?.name,
        ...t.assignees.map((a) => a.name),
      ),
  );
  const counts = { mine: mine!.length, open: open!.length, done: done!.length };

  return (
    <div className="grid w-full gap-4">
      <PageHeader eyebrow="Operations" title="Tasks" />
      <SectionTabs tabs={tabsFor(canCreate, counts)} active={tab} />
      <FormError message={sp.error} />
      <ListToolbar
        q={sp.q}
        placeholder="Search by ID, name, project or person"
        view={view}
        keep={{ tab: tab === "mine" ? undefined : tab, status }}
      >
        {tab !== "done" && (
          <form className="flex items-center gap-2">
            {tab !== "mine" && <input type="hidden" name="tab" value={tab} />}
            {sp.q && <input type="hidden" name="q" value={sp.q} />}
            <select
              name="status"
              defaultValue={status ?? ""}
              aria-label="Status"
              className={`${selectClass} h-9 w-auto`}
            >
              <option value="">Any status</option>
              {Object.entries(TASK_STATUS_LABELS)
                .filter(([k]) => k !== "done")
                .map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
            </select>
            <Button type="submit" size="sm" variant="outline">
              Filter
            </Button>
          </form>
        )}
      </ListToolbar>
      {shown.length === 0 ? (
        <EmptyState
          title={
            sp.q || status
              ? "No tasks match"
              : tab === "mine"
                ? "Nothing assigned to you"
                : tab === "open"
                  ? "No open tasks"
                  : "No finished tasks yet"
          }
          action={
            canCreate && !sp.q && tab !== "done"
              ? { label: "New task", href: "/dashboard/tasks?tab=new" }
              : undefined
          }
        />
      ) : (
        <TaskList tasks={shown} view={view} today={today} />
      )}
    </div>
  );
}

function tabsFor(
  canCreate: boolean,
  counts?: Record<"mine" | "open" | "done", number>,
): SectionTab[] {
  return [
    { key: "mine", label: "Assigned to me", href: "/dashboard/tasks", count: counts?.mine },
    { key: "open", label: "All open", href: "/dashboard/tasks?tab=open", count: counts?.open },
    { key: "done", label: "Done", href: "/dashboard/tasks?tab=done", count: counts?.done },
    ...(canCreate
      ? [{ key: "new", label: "New task", href: "/dashboard/tasks?tab=new", create: true }]
      : []),
  ];
}
