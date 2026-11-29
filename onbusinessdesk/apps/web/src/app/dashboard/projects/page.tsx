import { listContacts, listProjects } from "@obd/application";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { projectStatusLabel } from "@/lib/labels";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { createProjectAction } from "./actions";
import { ProjectFields } from "./project-fields";
import { PageHeader } from "@/components/page-header";

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; archived?: string }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  if (!access.permissions["project.project.read"]) notFound();
  const { error, archived } = await searchParams;
  const showArchived = archived === "1";
  const db = getDb();
  const projects = await listProjects(db, actor, org.id, { includeArchived: showArchived });
  const canCreate = Boolean(access.permissions["project.project.create"]);
  const clients =
    canCreate && access.permissions["crm.contact.read"]
      ? (await listContacts(db, actor, org.id)).filter((c) => c.kind === "client")
      : [];

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4">
      <PageHeader eyebrow="Projects & Delivery" title={"Projects"} />
      <FormError message={error} />

      {canCreate && (
        <Card>
          <CardHeader>
            <CardTitle>New project</CardTitle>
          </CardHeader>
          <CardContent>
            <form action={createProjectAction} className="grid gap-4">
              <ProjectFields clients={clients} />
              <Button type="submit" className="w-fit">
                Create project
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{showArchived ? "All projects" : "Current projects"}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          {projects.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {canCreate
                ? "No projects yet. Create your first one above."
                : "You haven't been added to a project yet."}
            </p>
          ) : (
            <ul className="divide-y text-sm">
              {projects.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <Link
                    href={`/dashboard/projects/${p.id}`}
                    className="font-medium hover:underline"
                  >
                    {p.name}
                  </Link>
                  <span className="text-muted-foreground">
                    {p.clientName && `${p.clientName} · `}
                    {projectStatusLabel(p.status)}
                    {p.dueDate && ` · due ${p.dueDate}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Link
            href={showArchived ? "/dashboard/projects" : "/dashboard/projects?archived=1"}
            className="text-sm text-muted-foreground hover:underline"
          >
            {showArchived ? "Hide archived projects" : "Show archived projects"}
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
