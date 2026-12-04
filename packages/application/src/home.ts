import {
  contacts,
  memberships,
  organizations,
  projectMembers,
  projects,
  taskAssignees,
  tasks,
  users,
  withTenant,
  type Db,
  type Tx,
} from "@obd/db";
import { resolveScope, type PermissionKey } from "@obd/domain";
import { and, asc, count, eq, inArray, isNull, lt, lte, ne, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import { AUTHZ_OPTIONS, loadMember } from "./authorization";
import { AppError } from "./errors";
import { seatsUsed } from "./invitations";
import type { Actor } from "./organizations";

const SOON_TASK_DAYS = 7;
const SOON_PROJECT_DAYS = 14;
const LIST_LIMIT = 5;

/** Adds days to a YYYY-MM-DD date, staying in plain calendar dates (no timezones involved). */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export type HomeTask = {
  id: string;
  title: string;
  dueDate: string | null;
  projectId: string;
  projectName: string;
  assigneeName: string | null;
};
export type HomeProject = {
  id: string;
  name: string;
  dueDate: string;
  clientName: string | null;
  overdue: boolean;
  tasksTotal: number;
  tasksDone: number;
};

/**
 * Everything on the home page. Each part is null when the person's role doesn't cover it,
 * so the page simply leaves that card out.
 */
export type HomeSummary = {
  /** For the greeting: the person's name if they gave one, else null. */
  myName: string | null;
  /**
   * doneToday / dueNow drive the progress ring on the home banner:
   * tasks I finished today, and my open tasks due today or earlier.
   */
  myTasks: {
    open: number;
    overdue: number;
    dueNow: number;
    doneToday: number;
    upcoming: HomeTask[];
  } | null;
  projects: { active: number; dueSoon: HomeProject[] } | null;
  overdueTasks: { count: number; items: HomeTask[] } | null;
  unassignedTasks: number | null;
  clients: number | null;
  team: { members: number; seatsUsed: number; seatLimit: number } | null;
};

/** Matches todayIn() in the web app. A per-business timezone setting comes in week 6. */
const BUSINESS_TIMEZONE = "Asia/Colombo";

const OPEN_PROJECT = notInArray(projects.status, ["completed", "archived"]);
/** The task's people, by name ("Nimali Perera, Kasun"), or null when nobody is on it. */
const assigneeName = sql<
  string | null
>`(select string_agg(coalesce(nullif(trim(u.full_name), ''), split_part(u.email, '@', 1)), ', ' order by ta.created_at) from ${taskAssignees} ta join ${users} u on u.id = ta.user_id where ta.task_id = ${tasks.id})`;

/** "today" is passed in (YYYY-MM-DD in the business's timezone), which also keeps this testable. */
export async function getHomeSummary(
  db: Db,
  actor: Actor,
  orgId: string,
  today: string,
): Promise<HomeSummary> {
  if (!z.iso.date().safeParse(today).success) throw new AppError("VALIDATION", "Invalid date");

  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const member = await loadMember(tx, actor, orgId);
    if (!member) throw new AppError("FORBIDDEN", "You don't have permission to do that.");
    const scope = (p: PermissionKey) =>
      resolveScope(member.roleKey, p, member.grants, AUTHZ_OPTIONS);

    const [me] = await tx
      .select({ name: users.fullName })
      .from(users)
      .where(eq(users.id, actor.userId));

    const myProjectIds = (
      await tx
        .select({ id: projectMembers.projectId })
        .from(projectMembers)
        .where(and(eq(projectMembers.orgId, orgId), eq(projectMembers.userId, actor.userId)))
    ).map((r) => r.id);

    /** Limits a query to the projects this scope covers: all of them, or only the person's own. */
    const inScope = (s: ReturnType<typeof scope>) => {
      if (s === "ALL") return eq(projects.orgId, orgId);
      if (s === "PROJ" && myProjectIds.length) return inArray(projects.id, myProjectIds);
      return null;
    };

    const summary: HomeSummary = {
      myName: me?.name ?? null,
      myTasks: null,
      projects: null,
      overdueTasks: null,
      unassignedTasks: null,
      clients: null,
      team: null,
    };

    // ---------- my tasks ----------
    if (scope("project.task.read")) {
      const mine = and(
        eq(tasks.orgId, orgId),
        sql`exists (select 1 from ${taskAssignees} ta where ta.task_id = ${tasks.id} and ta.user_id = ${actor.userId})`,
        ne(tasks.status, "done"),
        ne(projects.status, "archived"),
      );
      const [counts] = await tx
        .select({
          open: count(),
          overdue: sql<number>`count(*) filter (where ${tasks.dueDate} < ${today})`.mapWith(Number),
          dueNow: sql<number>`count(*) filter (where ${tasks.dueDate} <= ${today})`.mapWith(Number),
        })
        .from(tasks)
        .innerJoin(projects, eq(projects.id, tasks.projectId))
        .where(mine);
      const upcoming = await tx
        .select({
          id: tasks.id,
          title: tasks.title,
          dueDate: tasks.dueDate,
          projectId: projects.id,
          projectName: projects.name,
          assigneeName: sql<string | null>`null`,
        })
        .from(tasks)
        .innerJoin(projects, eq(projects.id, tasks.projectId))
        .where(and(mine, lte(tasks.dueDate, addDays(today, SOON_TASK_DAYS))))
        .orderBy(asc(tasks.dueDate))
        .limit(LIST_LIMIT);
      // "today" is a date in the business's timezone; completed_at is a moment in time.
      const [done] = await tx
        .select({ n: count() })
        .from(tasks)
        .where(
          and(
            eq(tasks.orgId, orgId),
            sql`exists (select 1 from ${taskAssignees} ta where ta.task_id = ${tasks.id} and ta.user_id = ${actor.userId})`,
            eq(tasks.status, "done"),
            sql`(${tasks.completedAt} at time zone ${BUSINESS_TIMEZONE})::date = ${today}`,
          ),
        );
      summary.myTasks = {
        open: counts?.open ?? 0,
        overdue: counts?.overdue ?? 0,
        dueNow: counts?.dueNow ?? 0,
        doneToday: done?.n ?? 0,
        upcoming,
      };
    }

    // ---------- projects ----------
    const projectFilter = inScope(scope("project.project.read"));
    if (scope("project.project.read")) {
      if (!projectFilter) {
        summary.projects = { active: 0, dueSoon: [] };
      } else {
        const [active] = await tx
          .select({ n: count() })
          .from(projects)
          .where(and(projectFilter, OPEN_PROJECT));
        const dueSoon = await tx
          .select({
            id: projects.id,
            name: projects.name,
            dueDate: sql<string>`${projects.dueDate}`,
            clientName: contacts.name,
            tasksTotal:
              sql<number>`(select count(*) from ${tasks} where ${tasks.projectId} = ${projects.id})`.mapWith(
                Number,
              ),
            tasksDone:
              sql<number>`(select count(*) from ${tasks} where ${tasks.projectId} = ${projects.id} and ${tasks.status} = 'done')`.mapWith(
                Number,
              ),
          })
          .from(projects)
          .leftJoin(contacts, eq(contacts.id, projects.clientId))
          .where(
            and(
              projectFilter,
              OPEN_PROJECT,
              lte(projects.dueDate, addDays(today, SOON_PROJECT_DAYS)),
            ),
          )
          .orderBy(asc(projects.dueDate))
          .limit(LIST_LIMIT);
        summary.projects = {
          active: active?.n ?? 0,
          dueSoon: dueSoon.map((p) => ({ ...p, overdue: p.dueDate < today })),
        };
      }
    }

    // ---------- overdue tasks across the projects whose tasks the person can see ----------
    const taskFilter = inScope(scope("project.task.read"));
    if (scope("project.task.read")) {
      if (!taskFilter) {
        summary.overdueTasks = { count: 0, items: [] };
      } else {
        const overdue = and(
          taskFilter,
          eq(tasks.orgId, orgId),
          ne(tasks.status, "done"),
          ne(projects.status, "archived"),
          lt(tasks.dueDate, today),
        );
        const [n] = await tx
          .select({ n: count() })
          .from(tasks)
          .innerJoin(projects, eq(projects.id, tasks.projectId))
          .where(overdue);
        const items = await tx
          .select({
            id: tasks.id,
            title: tasks.title,
            dueDate: tasks.dueDate,
            projectId: projects.id,
            projectName: projects.name,
            assigneeName,
          })
          .from(tasks)
          .innerJoin(projects, eq(projects.id, tasks.projectId))
          .where(overdue)
          .orderBy(asc(tasks.dueDate))
          .limit(LIST_LIMIT);
        summary.overdueTasks = { count: n?.n ?? 0, items };
      }
    }

    // ---------- unassigned work, for people who hand out tasks ----------
    const assignFilter = inScope(scope("project.task.assign"));
    if (scope("project.task.assign")) {
      summary.unassignedTasks = assignFilter
        ? await countWhere(
            tx,
            and(
              assignFilter,
              eq(tasks.orgId, orgId),
              sql`not exists (select 1 from ${taskAssignees} ta where ta.task_id = ${tasks.id})`,
              ne(tasks.status, "done"),
              ne(projects.status, "archived"),
            ),
          )
        : 0;
    }

    // ---------- clients and team ----------
    if (scope("crm.contact.read") === "ALL") {
      const [c] = await tx.select({ n: count() }).from(contacts).where(eq(contacts.orgId, orgId));
      summary.clients = c?.n ?? 0;
    }
    if (scope("iam.member.invite")) {
      const [m] = await tx
        .select({ n: count() })
        .from(memberships)
        .where(and(eq(memberships.orgId, orgId), eq(memberships.status, "active")));
      const [org] = await tx
        .select({ seatLimit: organizations.seatLimit })
        .from(organizations)
        .where(eq(organizations.id, orgId));
      summary.team = {
        members: m?.n ?? 0,
        seatsUsed: await seatsUsed(tx, orgId),
        seatLimit: org?.seatLimit ?? 0,
      };
    }

    return summary;
  });
}

async function countWhere(tx: Tx, where: ReturnType<typeof and>) {
  const [r] = await tx
    .select({ n: count() })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(where);
  return r?.n ?? 0;
}
