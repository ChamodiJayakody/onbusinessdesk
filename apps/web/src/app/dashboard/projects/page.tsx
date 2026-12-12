import { listContacts, listProjects, type ProjectSummary } from "@obd/application";
import { CalendarDays, UsersRound } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormError } from "@/components/form-error";
import { Notice } from "@/components/time/time-bits";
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
  }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  if (!access.permissions["project.project.read"]) notFound();
  const sp = await searchParams;
  const canCreate = Boolean(access.permissions["project.project.create"]);
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : "active";
  if (tab === "new" && !canCreate) notFound();
  const view = await listView(sp.view);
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
      : projects.filter((p) => inTab(p, tab) && matches(sp.q, p.name, p.clientName));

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
            q={sp.q}
            placeholder="Search projects or clients"
            view={view}
            keep={{ tab: tab === "active" ? undefined : tab }}
          />
          {shown.length === 0 ? (
            <EmptyState
              title={sp.q ? "No projects match your search" : "No projects here yet"}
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
                    className="grid h-full gap-3 rounded-lg border bg-card p-4 transition-colors hover:border-primary/50"
                  >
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
            <div className="overflow-x-auto rounded-lg border bg-card">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Project</th>
                    <th className="px-4 py-2.5 font-semibold">Client</th>
                    <th className="px-4 py-2.5 font-semibold">Status</th>
                    <th className="px-4 py-2.5 font-semibold">Progress</th>
                    <th className="px-4 py-2.5 font-semibold">People</th>
                    <th className="px-4 py-2.5 font-semibold">Start</th>
                    <th className="px-4 py-2.5 font-semibold">Due</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {shown.map((p) => (
                    <tr key={p.id} className="hover:bg-muted/40">
                      <td className="px-4 py-2.5">
                        <Link
                          href={`/dashboard/projects/${p.id}`}
                          className="font-semibold hover:underline"
                        >
                          {p.name}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">{p.clientName ?? "—"}</td>
                      <td className="px-4 py-2.5">
                        <StatusPill status={p.status} />
                      </td>
                      <td className="px-4 py-2.5">
                        <Progress done={p.doneCount} total={p.taskCount} />
                      </td>
                      <td className="px-4 py-2.5 tabular-nums">{p.memberCount}</td>
                      <td className="px-4 py-2.5 text-muted-foreground tabular-nums">
                        {p.startDate ?? "—"}
                      </td>
                      <td className="px-4 py-2.5">{dueText(p, today)}</td>
                    </tr>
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
