import { listTaskProjects, listTasks, type TaskFilter } from "@obd/application";
import { addDays, taskKey } from "@obd/domain";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createTaskAction } from "@/app/dashboard/projects/task-actions";
import { FormError } from "@/components/form-error";
import { Modal } from "@/components/modal";
import { Notice } from "@/components/time/time-bits";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/section/empty-state";
import { ListToolbar, matches } from "@/components/section/list-toolbar";
import { ColumnChooser } from "@/components/section/column-chooser";
import { LiveSelect } from "@/components/section/live-filters";
import { SectionTabs, type SectionTab } from "@/components/section/section-tabs";
import { TaskFields } from "@/components/tasks/task-form";
import { TaskList } from "@/components/tasks/task-list";
import { Button } from "@/components/ui/button";
import { TASK_PRIORITY_LABELS, TASK_STATUS_LABELS, todayIn } from "@/lib/labels";
import { TASK_COLUMNS } from "@/lib/columns";
import { hiddenColumns } from "@/server/columns";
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
    message?: string;
    project?: string;
    status?: string;
    priority?: string;
    from?: string;
    person?: string;
    due?: string;
  }>;
}) {
  const { actor, org, access, runningTimer } = await requireActiveOrg();
  if (!access.permissions["project.task.read"]) notFound();
  const sp = await searchParams;
  const db = getDb();
  const canCreate = Boolean(access.permissions["project.task.create"]);
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : "mine";
  if (tab === "new" && !canCreate) notFound();
  const view = await listView(sp.view, "tasks");
  const today = todayIn();

  // all three lists load together, so each tab can show its count
  const [mine, open, done] = await Promise.all(
    (["mine", "open", "done"] as TaskFilter[]).map((f) => listTasks(db, actor, org.id, f)),
  );
  const lists = { mine: mine!, open: open!, done: done! };
  const listTab = tab === "new" ? "mine" : tab;
  const status = sp.status && sp.status in TASK_STATUS_LABELS ? sp.status : undefined;
  const priority = sp.priority && sp.priority in TASK_PRIORITY_LABELS ? sp.priority : undefined;
  const weekEnd = addDays(today, 7);
  const dueOk = (d: string | null) =>
    !sp.due ||
    (sp.due === "late" && d !== null && d < today) ||
    (sp.due === "week" && d !== null && d >= today && d <= weekEnd) ||
    (sp.due === "none" && d === null);
  const shown = lists[listTab].filter(
    (t) =>
      (!status || t.status === status) &&
      (!priority || t.priority === priority) &&
      (!sp.project || t.projectId === sp.project) &&
      (!sp.person || t.assignees.some((a) => a.userId === sp.person)) &&
      dueOk(t.dueDate) &&
      matches(
        sp.q,
        t.title,
        t.projectName,
        taskKey(t.number),
        t.reporter?.name,
        ...t.assignees.map((a) => a.name),
      ),
  );
  // filter choices come from the tasks in this tab
  const projectOptions = [
    ...new Map(lists[listTab].map((t) => [t.projectId, t.projectName])).entries(),
  ]
    .map(([value, label]) => ({ value, label }))
    .sort((x, y) => x.label.localeCompare(y.label));
  const personOptions = [
    ...new Map(lists[listTab].flatMap((t) => t.assignees.map((a) => [a.userId, a.name] as const))),
  ]
    .map(([value, label]) => ({ value, label }))
    .sort((x, y) => x.label.localeCompare(y.label));
  // the timer buttons come back to this exact list (tab and filters kept)
  const backQuery = new URLSearchParams(
    Object.entries({
      tab: listTab === "mine" ? "" : listTab,
      q: sp.q ?? "",
      status: sp.status ?? "",
      priority: sp.priority ?? "",
      project: sp.project ?? "",
      person: sp.person ?? "",
      due: sp.due ?? "",
      view: sp.view ?? "",
    }).filter(([, v]) => v),
  ).toString();
  const backHere = `/dashboard/tasks${backQuery ? `?${backQuery}` : ""}`;
  const hidden = await hiddenColumns("tasks");
  const filtered = Boolean(sp.q || status || priority || sp.project || sp.person || sp.due);
  const counts = { mine: mine!.length, open: open!.length, done: done!.length };

  // New task opens over the list (the list stays behind it)
  const projects = tab === "new" && canCreate ? await listTaskProjects(db, actor, org.id) : [];
  const first = projects.find((p) => p.id === sp.project);
  const ordered = first ? [first, ...projects.filter((p) => p !== first)] : projects;
  // opened from a project: closing and saving go back there
  const from = sp.from && /^\/dashboard\/projects\/[0-9a-f-]{36}$/.test(sp.from) ? sp.from : null;
  const closeNew = from ? `${from}?tab=tasks` : "/dashboard/tasks";
  const newTask =
    tab === "new" ? (
      <Modal title="New task" closeHref={closeNew} wide>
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
          <form action={createTaskAction} className="grid gap-6">
            {from && <input type="hidden" name="from" value={from} />}
            <TaskFields projects={ordered} meId={actor.userId} />
            <div className="flex gap-2 border-t pt-4">
              <Button type="submit">Create task</Button>
              <Button asChild variant="outline">
                <Link href={closeNew} scroll={false}>
                  Cancel
                </Link>
              </Button>
            </div>
          </form>
        )}
      </Modal>
    ) : null;

  return (
    <div className="grid w-full gap-4">
      {newTask}
      <PageHeader eyebrow="Operations" title="Tasks" />
      <SectionTabs tabs={tabsFor(canCreate, counts)} active={tab} />
      {tab !== "new" && <FormError message={sp.error} />}
      <Notice message={sp.message} />
      <ListToolbar
        list="tasks"
        placeholder="Search by ID, name, project or person"
        view={view}
        extra={
          view === "table" && <ColumnChooser list="tasks" columns={TASK_COLUMNS} hidden={hidden} />
        }
      >
        {listTab !== "done" && (
          <LiveSelect
            name="status"
            label="Status"
            anyLabel="Any status"
            options={Object.entries(TASK_STATUS_LABELS)
              .filter(([k]) => k !== "done")
              .map(([value, label]) => ({ value, label }))}
          />
        )}
        <LiveSelect
          name="priority"
          label="Priority"
          anyLabel="Any priority"
          options={Object.entries(TASK_PRIORITY_LABELS).map(([value, label]) => ({
            value,
            label,
          }))}
        />
        {projectOptions.length > 1 && (
          <LiveSelect
            name="project"
            label="Project"
            anyLabel="All projects"
            options={projectOptions}
          />
        )}
        {listTab !== "mine" && personOptions.length > 0 && (
          <LiveSelect name="person" label="Assigned to" anyLabel="Anyone" options={personOptions} />
        )}
        {listTab !== "done" && (
          <LiveSelect
            name="due"
            label="Due"
            anyLabel="Any due date"
            options={[
              { value: "late", label: "Late" },
              { value: "week", label: "Due in 7 days" },
              { value: "none", label: "No due date" },
            ]}
          />
        )}
      </ListToolbar>
      {shown.length === 0 ? (
        <EmptyState
          title={
            filtered
              ? "No tasks match"
              : listTab === "mine"
                ? "Nothing assigned to you"
                : listTab === "open"
                  ? "No open tasks"
                  : "No finished tasks yet"
          }
          action={
            canCreate && !filtered && listTab !== "done"
              ? { label: "New task", href: "/dashboard/tasks?tab=new" }
              : undefined
          }
        />
      ) : (
        <TaskList
          tasks={shown}
          view={view}
          today={today}
          runningTaskId={runningTimer?.taskId ?? null}
          back={backHere}
        />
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
