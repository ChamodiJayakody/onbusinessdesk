import { displayName } from "@obd/domain";
import {
  AppError,
  getProject,
  listContacts,
  listMembers,
  listProjectTasks,
} from "@obd/application";
import { notFound } from "next/navigation";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { projectStatusLabel, selectClass } from "@/lib/labels";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import {
  addProjectMemberAction,
  archiveProjectAction,
  removeProjectMemberAction,
  updateProjectAction,
} from "../actions";
import { ProjectFields } from "../project-fields";
import { TaskList } from "@/components/tasks/task-list";
import { EmptyState } from "@/components/section/empty-state";
import { listView } from "@/server/list-view";
import { ViewToggle } from "@/components/section/view-toggle";
import { todayIn } from "@/lib/labels";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { BackLink } from "@/components/page-header";
import { Attachments } from "@/components/files/attachments";

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; view?: string }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  const { id } = await params;
  const { error, view: viewParam } = await searchParams;
  const view = await listView(viewParam);
  const db = getDb();
  const project = await getProject(db, actor, org.id, id).catch((e) => {
    if (e instanceof AppError) notFound();
    throw e;
  });
  const tasks = await listProjectTasks(db, actor, org.id, id);
  const archived = project.status === "archived";
  const canEdit = project.can.update && !archived;

  const clients =
    canEdit && access.permissions["crm.contact.read"]
      ? (await listContacts(db, actor, org.id)).filter((c) => c.kind === "client")
      : [];
  const onProject = new Set(project.members.map((m) => m.userId));
  const addable = project.can.manageMembers
    ? (await listMembers(db, actor, org.id)).filter(
        (m) => m.status === "active" && !onProject.has(m.userId),
      )
    : [];

  return (
    <div className="grid w-full max-w-6xl gap-4">
      <BackLink href="/dashboard/projects">Projects</BackLink>
      <PageHeader eyebrow="Project" title={project.name} />
      <FormError message={error} />

      {tasks.can.read && (
        <section className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">Tasks ({tasks.tasks.length})</h2>
            <div className="flex items-center gap-2">
              <ViewToggle view={view} />
              {tasks.can.create && (
                <Button asChild size="sm">
                  <Link href={`/dashboard/tasks?tab=new&project=${project.id}`}>New task</Link>
                </Button>
              )}
            </div>
          </div>
          {tasks.tasks.length === 0 ? (
            <EmptyState
              title="No tasks yet"
              text="Break the project into tasks and put people on them."
              action={
                tasks.can.create
                  ? { label: "New task", href: `/dashboard/tasks?tab=new&project=${project.id}` }
                  : undefined
              }
            />
          ) : (
            <TaskList tasks={tasks.tasks} view={view} today={todayIn()} showProject={false} />
          )}
        </section>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Details</CardTitle>
          <CardDescription>
            {projectStatusLabel(project.status)}
            {project.clientName && ` · ${project.clientName}`}
            {project.dueDate && ` · due ${project.dueDate}`}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {canEdit ? (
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
                Save
              </Button>
            </form>
          ) : (
            <p className="whitespace-pre-wrap text-sm">
              {project.description ?? "No description."}
            </p>
          )}
          {project.can.archive && (
            <form action={archiveProjectAction} className="border-t pt-4">
              <input type="hidden" name="id" value={project.id} />
              <input type="hidden" name="archived" value={archived ? "false" : "true"} />
              <Button variant="outline" size="sm">
                {archived ? "Restore project" : "Archive project"}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>People on this project</CardTitle>
          <CardDescription>
            Members and Viewers only see the projects they are added to.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <ul className="divide-y text-sm">
            {project.members.map((m) => (
              <li key={m.userId} className="flex items-center justify-between gap-2 py-2">
                <span>
                  {displayName(m.fullName, m.email)}
                  {m.userId === actor.userId && (
                    <span className="text-muted-foreground"> (you)</span>
                  )}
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
            <form action={addProjectMemberAction} className="flex flex-wrap items-end gap-2">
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
      <Attachments
        actor={actor}
        orgId={org.id}
        ownerType="project"
        ownerId={project.id}
        back={`/dashboard/projects/${project.id}`}
        title="Project files"
      />
    </div>
  );
}
