import { listContacts, listProjects, type ProjectSummary } from "@obd/application";
import { CalendarDays, UsersRound } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormError } from "@/components/form-error";
import { Notice } from "@/components/time/time-bits";
import { ColorStrip } from "@/components/projects/color-strip";
import { ProjectRow } from "@/components/projects/project-row";
import { ColumnChooser } from "@/components/section/column-chooser";
import { LiveSelect } from "@/components/section/live-filters";
import { PROJECT_COLUMNS } from "@/lib/columns";
import { hiddenColumns } from "@/server/columns";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/section/empty-state";
import { ListToolbar, matches } from "@/components/section/list-toolbar";
import { SectionTabs, type SectionTab } from "@/components/section/section-tabs";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { isOverdue, projectStatusLabel, todayIn } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { getDb } from "@/server/db";
import { listView } from "@/server/list-view";
import { requireActiveOrg } from "@/server/session";
import { createProjectAction } from "./actions";
import { ProjectFields } from "./project-fields";

const TABS = ["active", "completed", "archived", "new"] as const;
type Tab = (typeof TABS)[number];

const inTab = (p: ProjectSummary, tab: Tab) =>
  tab === "active"
    ? p.status === "active" || p.status === "on_hold"
    : tab === "completed"
      ? p.status === "completed"
      : p.status === "archived";

const STATUS_STYLE: Record<string, string> = {
  active: "bg-[#e2f5ea] text-[#13703f]",
  on_hold: "bg-[#fff3dc] text-[#9a5b00]",
  completed: "bg-[#e6ecf4] text-[#1e3a5f]",
  archived: "bg-muted text-muted-foreground",
};

function StatusPill({ status }: { status: string }) {
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap",
        STATUS_STYLE[status],
      )}
    >
      {projectStatusLabel(status)}
    </span>
  );
}

function Progress({ done, total }: { done: number; total: number }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="grid min-w-[110px] gap-1">
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs text-muted-foreground tabular-nums">
        {total ? `${done} of ${total} tasks` : "No tasks yet"}
      </span>
    </div>
  );
}

const dueText = (p: ProjectSummary, today: string) =>
  p.dueDate ? (
    <span
      className={cn(
        "tabular-nums",
        isOverdue(p.dueDate, p.status === "completed" ? "done" : "open", today) &&
          "font-semibold text-destructive",
      )}
    >
      {p.dueDate}
    </span>
  ) : (
    <span className="text-muted-foreground">—</span>
  );

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    tab?: string;
    q?: string;
    view?: string;
    deleted?: string;
    client?: string;
    status?: string;
  }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  if (!access.permissions["project.project.read"]) notFound();
  const sp = await searchParams;
  const canCreate = Boolean(access.permissions["project.project.create"]);
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : "active";
  if (tab === "new" && !canCreate) notFound();
  const view = await listView(sp.view, "projects");
  const db = getDb();
  const today = todayIn();

  const [projects, clients] = await Promise.all([
    listProjects(db, actor, org.id, { includeArchived: true }),
    tab === "new" && access.permissions["crm.contact.read"]
      ? listContacts(db, actor, org.id).then((c) => c.filter((x) => x.kind === "client"))
      : Promise.resolve([]),
  ]);
  const count = (t: Tab) => projects.filter((p) => inTab(p, t)).length;
  const href = (t: Tab) =>
    t === "active" ? "/dashboard/projects" : `/dashboard/projects?tab=${t}`;
  const tabs: SectionTab[] = [
    { key: "active", label: "Current", href: href("active"), count: count("active") },
    { key: "completed", label: "Completed", href: href("completed"), count: count("completed") },
    { key: "archived", label: "Archived", href: href("archived"), count: count("archived") },
    ...(canCreate ? [{ key: "new", label: "New project", href: href("new"), create: true }] : []),
  ];
  const shown =
    tab === "new"
      ? []
      : projects.filter(
          (p) =>
            inTab(p, tab) &&
            (!sp.client || (p.clientName ?? "") === sp.client) &&
            (!sp.status || p.status === sp.status) &&
            matches(sp.q, p.name, p.clientName),
        );
  const clientOptions = [
    ...new Set(projects.filter((p) => inTab(p, tab)).map((p) => p.clientName ?? "")),
  ]
    .filter(Boolean)
    .sort()
    .map((c) => ({ value: c, label: c }));
  const backQuery = new URLSearchParams(
    Object.entries({
      tab: tab === "active" ? "" : tab,
      q: sp.q ?? "",
      client: sp.client ?? "",
      status: sp.status ?? "",
      view: sp.view ?? "",
    }).filter(([, v]) => v),
  ).toString();
  const backHere = `/dashboard/projects${backQuery ? `?${backQuery}` : ""}`;
  const hidden = await hiddenColumns("projects");

  return (
    <div className="grid w-full gap-4">
      <PageHeader eyebrow="Operations" title="Projects" />
      <SectionTabs tabs={tabs} active={tab} />
      <FormError message={sp.error} />
      <Notice message={sp.deleted ? "Project deleted." : undefined} />

      {tab === "new" ? (
        <Card className="max-w-3xl">
          <CardContent className="pt-6">
            <form action={createProjectAction} className="grid gap-4">
              <ProjectFields clients={clients} />
              <div className="flex gap-2">
                <Button type="submit">Create project</Button>
                <Button asChild variant="outline">
                  <Link href="/dashboard/projects">Cancel</Link>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : (
        <>
          <ListToolbar
            list="projects"
            placeholder="Search projects or clients"
            view={view}
            extra={
              view === "table" && (
                <ColumnChooser list="projects" columns={PROJECT_COLUMNS} hidden={hidden} />
              )
            }
          >
            {clientOptions.length > 0 && (
              <LiveSelect
                name="client"
                label="Client"
                anyLabel="All clients"
                options={clientOptions}
              />
            )}
            {tab === "active" && (
              <LiveSelect
                name="status"
                label="Status"
                anyLabel="Active and on hold"
                options={[
                  { value: "active", label: "Active" },
                  { value: "on_hold", label: "On hold" },
                ]}
              />
            )}
          </ListToolbar>
          {shown.length === 0 ? (
            <EmptyState
              title={sp.q || sp.client || sp.status ? "No projects match" : "No projects here yet"}
              text={
                sp.q
                  ? "Try another name, or clear the search."
                  : tab === "active"
                    ? canCreate
                      ? "Create a project to start adding tasks, people and costs."
                      : "You haven't been added to a project yet."
                    : undefined
              }
              action={
                canCreate && tab === "active" && !sp.q
                  ? { label: "New project", href: href("new") }
                  : undefined
              }
            />
          ) : view === "cards" ? (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {shown.map((p) => (
                <li key={p.id}>
                  <Link
                    href={`/dashboard/projects/${p.id}`}
                    className="relative grid h-full gap-3 overflow-hidden rounded-lg border bg-card p-4 pl-5 transition-colors hover:border-primary/50"
                  >
                    <ColorStrip color={p.color} className="inset-y-0 w-1.5 rounded-none" />
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-bold">{p.name}</p>
                        <p className="truncate text-sm text-muted-foreground">
                          {p.clientName ?? "No client"}
                        </p>
                      </div>
                      <StatusPill status={p.status} />
                    </div>
                    <Progress done={p.doneCount} total={p.taskCount} />
                    <div className="flex items-center gap-4 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <CalendarDays className="size-3.5" aria-hidden /> Due {dueText(p, today)}
                      </span>
                      <span className="flex items-center gap-1">
                        <UsersRound className="size-3.5" aria-hidden /> {p.memberCount}
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div data-cols="projects" className="overflow-x-auto rounded-lg border bg-card">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Project</th>
                    <th data-col="client" className="px-4 py-2.5 font-semibold">
                      Client
                    </th>
                    <th data-col="status" className="px-4 py-2.5 font-semibold">
                      Status
                    </th>
                    <th data-col="progress" className="px-4 py-2.5 font-semibold">
                      Progress
                    </th>
                    <th data-col="people" className="px-4 py-2.5 font-semibold">
                      People
                    </th>
                    <th data-col="start" className="px-4 py-2.5 font-semibold">
                      Start
                    </th>
                    <th data-col="due" className="px-4 py-2.5 font-semibold">
                      Due
                    </th>
                    <th className="w-12">
                      <span className="sr-only">Change</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {shown.map((p) => (
                    <ProjectRow
                      key={p.id}
                      p={p}
                      back={backHere}
                      statusPill={<StatusPill status={p.status} />}
                      progress={<Progress done={p.doneCount} total={p.taskCount} />}
                      due={dueText(p, today)}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
