import {
  AppError,
  getProject,
  getProjectTime,
  listInvoiceTemplates,
  listContacts,
  listMembers,
  listProjectTasks,
} from "@obd/application";
import { Avatar } from "@/components/profile/avatar";
import { displayName } from "@obd/domain";
import { CalendarDays, CircleCheck, UsersRound } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Attachments } from "@/components/files/attachments";
import { FormError } from "@/components/form-error";
import { ConfirmDelete } from "@/components/confirm-delete";
import { BackLink, PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/section/empty-state";
import { SectionTabs, type SectionTab } from "@/components/section/section-tabs";
import { ViewToggle } from "@/components/section/view-toggle";
import { TaskList } from "@/components/tasks/task-list";
import { ProjectTimeTab } from "@/components/time/project-time";
import { Notice } from "@/components/time/time-bits";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { isOverdue, projectStatusLabel, selectClass, todayIn } from "@/lib/labels";
import { ColumnChooser } from "@/components/section/column-chooser";
import { TASK_COLUMNS } from "@/lib/columns";
import { hiddenColumns } from "@/server/columns";
import { getDb } from "@/server/db";
import { listView } from "@/server/list-view";
import { requireActiveOrg } from "@/server/session";
import {
  addProjectMemberAction,
  archiveProjectAction,
  deleteProjectAction,
  removeProjectMemberAction,
  updateProjectAction,
} from "../actions";
import { ProjectFields } from "../project-fields";

const TABS = ["details", "tasks", "time", "people", "settings"] as const;
type Tab = (typeof TABS)[number];

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    error?: string;
    view?: string;
    tab?: string;
    saved?: string;
    message?: string;
  }>;
}) {
  const { actor, org, access, runningTimer } = await requireActiveOrg();
  const { id } = await params;
  const sp = await searchParams;
  const db = getDb();
  // both at once: each is a round trip to the database
  const [project, tasks] = await Promise.all([
    getProject(db, actor, org.id, id),
    listProjectTasks(db, actor, org.id, id),
  ]).catch((e) => {
    if (e instanceof AppError) notFound();
    throw e;
  });
  const archived = project.status === "archived";
  const canEdit = project.can.update && !archived;
  const showSettings = canEdit || project.can.archive || project.can.delete;

  const wanted = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : null;
  const tab: Tab =
    wanted === "settings" && !showSettings
      ? "details"
      : wanted === "tasks" && !tasks.can.read
        ? "details"
        : wanted === "time" && !tasks.can.read
          ? "details"
          : (wanted ?? "details");

  const base = `/dashboard/projects/${project.id}`;
  const done = tasks.tasks.filter((t) => t.status === "done").length;
  // Details comes first: what the project is, then its work
  const tabs: SectionTab[] = [
    { key: "details", label: "Details", href: base },
    ...(tasks.can.read
      ? [{ key: "tasks", label: "Tasks", href: `${base}?tab=tasks`, count: tasks.tasks.length }]
      : []),
    ...(tasks.can.read ? [{ key: "time", label: "Time", href: `${base}?tab=time` }] : []),
    ...(tasks.can.read
      ? [{ key: "chat", label: "Chat", href: `/dashboard/chat/p-${project.id}` }]
      : []),
    { key: "people", label: "People", href: `${base}?tab=people`, count: project.members.length },
    ...(showSettings ? [{ key: "settings", label: "Settings", href: `${base}?tab=settings` }] : []),
  ];

  const [clients, addable, time, templates] = await Promise.all([
    tab === "settings" && canEdit && access.permissions["crm.contact.read"]
      ? listContacts(db, actor, org.id).then((c) => c.filter((x) => x.kind === "client"))
      : Promise.resolve([]),
    tab === "people" && project.can.manageMembers
      ? listMembers(db, actor, org.id).then((all) => {
          const on = new Set(project.members.map((m) => m.userId));
          return all.filter((m) => m.status === "active" && !on.has(m.userId));
        })
      : Promise.resolve([]),
    tab === "time" ? getProjectTime(db, actor, org.id, project.id) : null,
    tab === "time" && access.permissions["finance.invoice.read"]
      ? listInvoiceTemplates(db, actor, org.id)
      : null,
  ]);
  const newTask = `/dashboard/tasks?tab=new&project=${project.id}&from=${encodeURIComponent(`/dashboard/projects/${project.id}`)}`;
  const view = await listView(sp.view, "project-tasks");
  const hiddenCols = await hiddenColumns("project-tasks");
  const today = todayIn();

  return (
    <div className="grid w-full max-w-6xl gap-4">
      <BackLink href="/dashboard/projects" current={project.name}>
        Projects
      </BackLink>
      {project.color && (
        <span
          aria-hidden
          className="-mb-2 h-1.5 w-14 rounded-full"
          style={{ backgroundColor: project.color }}
        />
      )}
      <PageHeader
        eyebrow={[projectStatusLabel(project.status), project.clientName]
          .filter(Boolean)
          .join(" · ")}
        title={project.name}
      />
      <SectionTabs tabs={tabs} active={tab} />
      <FormError message={sp.error} />
      <Notice message={sp.message} />

      {tab === "tasks" && (
        <section className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              {done} of {tasks.tasks.length} done
            </p>
            <div className="flex items-center gap-2">
              {view === "table" && (
                <ColumnChooser
                  list="project-tasks"
                  columns={TASK_COLUMNS.filter((c) => c.key !== "project")}
                  hidden={hiddenCols}
                />
              )}
              <ViewToggle view={view} list="project-tasks" />
              {tasks.can.create && (
                <Button asChild size="sm">
                  <Link href={newTask}>New task</Link>
                </Button>
              )}
            </div>
          </div>
          {tasks.tasks.length === 0 ? (
            <EmptyState
              title="No tasks yet"
              text="Break the project into tasks and put people on them."
              action={tasks.can.create ? { label: "New task", href: newTask } : undefined}
            />
          ) : (
            <TaskList
              tasks={tasks.tasks}
              view={view}
              today={today}
              showProject={false}
              runningTaskId={runningTimer?.taskId ?? null}
              back={`/dashboard/projects/${project.id}?tab=tasks`}
              list="project-tasks"
            />
          )}
        </section>
      )}

      {tab === "time" && time && (
        <ProjectTimeTab
          projectId={project.id}
          time={time}
          today={today}
          templates={templates?.templates ?? []}
          defaultTemplate={templates?.defaultKey ?? "standard"}
        />
      )}

      {tab === "details" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <div className="grid content-start gap-4">
            <Card>
              <CardHeader>
                <CardTitle>About this project</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm leading-relaxed whitespace-pre-wrap">
                  {project.description ?? "No description yet."}
                </p>
              </CardContent>
            </Card>
            {/* the project's files sit with its details (briefs, contracts, designs) */}
            <Attachments
              actor={actor}
              orgId={org.id}
              ownerType="project"
              ownerId={project.id}
              back={base}
              title="Project files"
            />
          </div>
          <Card>
            <CardContent className="grid gap-3 pt-6 text-sm">
              <Fact label="Status" value={projectStatusLabel(project.status)} />
              <Fact label="Client" value={project.clientName ?? "—"} />
              <Fact label="Start date" value={project.startDate ?? "—"} />
              <Fact
                label="Due date"
                value={project.dueDate ?? "—"}
                warn={
                  !!project.dueDate &&
                  isOverdue(
                    project.dueDate,
                    project.status === "completed" ? "done" : "open",
                    today,
                  )
                }
              />
              <div className="flex items-center gap-4 border-t pt-3 text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <CircleCheck className="size-4" aria-hidden /> {done}/{tasks.tasks.length} tasks
                </span>
                <span className="flex items-center gap-1.5">
                  <UsersRound className="size-4" aria-hidden /> {project.members.length} people
                </span>
                {project.dueDate && (
                  <span className="flex items-center gap-1.5">
                    <CalendarDays className="size-4" aria-hidden /> {project.dueDate}
                  </span>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "people" && (
        <Card className="max-w-3xl">
          <CardHeader>
            <CardTitle>People on this project</CardTitle>
            <CardDescription>
              Members and Viewers only see the projects they are added to.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <ul className="divide-y text-sm">
              {project.members.map((m) => (
                <li key={m.userId} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="flex items-center gap-3">
                    <Avatar
                      name={displayName(m.fullName, m.email)}
                      userId={m.userId}
                      className="flex size-8 items-center justify-center rounded-full bg-secondary text-[11px] font-bold text-secondary-foreground"
                    />
                    <span>
                      <span className="font-semibold">{displayName(m.fullName, m.email)}</span>
                      {m.userId === actor.userId && (
                        <span className="text-muted-foreground"> (you)</span>
                      )}
                      <span className="block text-xs text-muted-foreground">
                        {
                          tasks.tasks.filter((t) =>
                            t.assignees.some((a) => a.userId === m.userId && t.status !== "done"),
                          ).length
                        }{" "}
                        open tasks
                      </span>
                    </span>
                  </span>
                  {project.can.manageMembers && (
                    <form action={removeProjectMemberAction}>
                      <input type="hidden" name="id" value={project.id} />
                      <input type="hidden" name="userId" value={m.userId} />
                      <Button size="sm" variant="ghost">
                        Remove
                      </Button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
            {project.can.manageMembers && addable.length > 0 && (
              <form
                action={addProjectMemberAction}
                className="flex flex-wrap items-end gap-2 border-t pt-4"
              >
                <input type="hidden" name="id" value={project.id} />
                <div className="grid gap-2">
                  <Label htmlFor="userId">Add someone</Label>
                  <select id="userId" name="userId" className={`${selectClass} min-w-56`}>
                    {addable.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {displayName(m.fullName, m.email)}
                      </option>
                    ))}
                  </select>
                </div>
                <Button variant="outline">Add to project</Button>
              </form>
            )}
          </CardContent>
        </Card>
      )}

      {tab === "settings" && showSettings && (
        <div className="grid max-w-3xl gap-4">
          {sp.saved && (
            <p
              role="status"
              className="rounded-md bg-[#e2f5ea] px-3 py-2 text-sm font-semibold text-[#13703f]"
            >
              Saved.
            </p>
          )}
          {canEdit && (
            <Card>
              <CardHeader>
                <CardTitle>Edit project</CardTitle>
              </CardHeader>
              <CardContent>
                <form action={updateProjectAction} className="grid gap-4">
                  <input type="hidden" name="id" value={project.id} />
                  <ProjectFields project={project} clients={clients} />
                  <div className="grid gap-2 sm:max-w-xs">
                    <Label htmlFor="status">Status</Label>
                    <select
                      id="status"
                      name="status"
                      defaultValue={project.status}
                      className={selectClass}
                    >
                      <option value="active">Active</option>
                      <option value="on_hold">On hold</option>
                      <option value="completed">Completed</option>
                    </select>
                  </div>
                  <Button type="submit" className="w-fit">
                    Save changes
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}
          {project.can.archive && (
            <Card>
              <CardHeader>
                <CardTitle>{archived ? "Restore project" : "Archive project"}</CardTitle>
                <CardDescription>
                  {archived
                    ? "Brings the project back so its tasks can be changed again."
                    : "Hides the project from the current list and freezes its tasks. Nothing is deleted."}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form action={archiveProjectAction}>
                  <input type="hidden" name="id" value={project.id} />
                  <input type="hidden" name="archived" value={archived ? "false" : "true"} />
                  <Button variant="outline">
                    {archived ? "Restore project" : "Archive project"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}
          {project.can.delete && (
            <Card className="border-destructive/30">
              <CardHeader>
                <CardTitle>Delete project</CardTitle>
                <CardDescription>
                  Removes the project for good, with its tasks, time records, chat and files.
                  Projects with invoices, quotes or money records can only be archived.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ConfirmDelete
                  action={deleteProjectAction}
                  fields={{ id: project.id }}
                  label="Delete project"
                  what="This can't be undone."
                  typeToConfirm={project.name}
                />
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

function Fact({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className={warn ? "font-semibold text-destructive" : "font-semibold"}>{value}</span>
    </div>
  );
}
