import {
  auditEvents,
  invoices,
  organizations,
  projectMembers,
  projects,
  taskAssignees,
  tasks,
  timeEntries,
  users,
  withTenant,
  type Db,
  type Tx,
} from "@obd/db";
import {
  dateIn,
  displayName,
  elapsedMinutes,
  formatEstimate,
  hoursHundredths,
  invoiceTotals,
  isIsoDate,
  MAX_ENTRY_MINUTES,
  Money,
  parseEstimate,
  scopeCovers,
  taskKey,
  timeValueMinor,
  weekDays,
  weekStart,
  type EffectiveScope,
} from "@obd/domain";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { authorize } from "./authorization";
import { AppError } from "./errors";
import { isUuid, optionalText, parseInput } from "./input";
import {
  baseCurrency,
  chooseTemplate,
  insertLines,
  myProjectIds,
  priceLines,
  scopeOf,
} from "./invoices";
import type { Actor } from "./organizations";
import { authorizeProject } from "./project-access";
import type { Person } from "./tasks";

/**
 * Time tracking. Everyone logs their OWN time, on tasks they may work on (the same rule as
 * changing the task). Managers with project reports see their team's time; people who see project
 * budgets see what the time is worth and set hourly rates; people who make invoices bill it.
 */

const FORBIDDEN = () => new AppError("FORBIDDEN", "You don't have permission to do that.");
const NOT_FOUND = () => new AppError("NOT_FOUND", "Time entry not found.");

// ---------- shared ----------

async function timeZoneOf(tx: Tx, orgId: string) {
  const [org] = await tx
    .select({ tz: organizations.timezone })
    .from(organizations)
    .where(eq(organizations.id, orgId));
  return org?.tz ?? "Asia/Colombo";
}

/** The business's usual way of charging, and a project's own choice (the project's wins if set). */
async function billingOf(tx: Tx, orgId: string, projectId: string) {
  const [row] = await tx
    .select({ org: organizations.timeBilling, project: projects.billingMethod })
    .from(projects)
    .innerJoin(organizations, eq(organizations.id, projects.orgId))
    .where(eq(projects.id, projectId));
  const method = (row?.project ?? row?.org ?? "fixed") as "hourly" | "fixed";
  return {
    hourly: method === "hourly",
    project: (row?.project ?? null) as "hourly" | "fixed" | null,
    business: (row?.org ?? "fixed") as "hourly" | "fixed",
  };
}

async function audit(
  tx: Tx,
  actor: Actor,
  orgId: string,
  action: string,
  id: string,
  data: object,
) {
  await tx.insert(auditEvents).values({
    orgId,
    actorType: "user",
    actorUserId: actor.userId,
    action,
    entityType: "time_entry",
    entityId: id,
    data,
  });
}

/**
 * The task time is logged on, and whether I may log time on it: I must be able to change the task
 * (own tasks for Members), and the project must not be archived.
 */
async function taskForLogging(tx: Tx, actor: Actor, orgId: string, taskId: string) {
  const [task] = isUuid(taskId)
    ? await tx
        .select({
          id: tasks.id,
          number: tasks.number,
          title: tasks.title,
          projectId: tasks.projectId,
          createdBy: tasks.createdBy,
          reporterId: tasks.reporterId,
        })
        .from(tasks)
        .where(and(eq(tasks.id, taskId), eq(tasks.orgId, orgId)))
        .limit(1)
    : [];
  if (!task) throw new AppError("NOT_FOUND", "Task not found.");
  const gate = await authorizeProject(
    tx,
    actor,
    orgId,
    task.projectId,
    "project.project.read",
  ).catch((e) => {
    throw e instanceof AppError ? new AppError("NOT_FOUND", "Task not found.") : e;
  });
  if (!gate.can("project.task.read")) throw new AppError("NOT_FOUND", "Task not found.");
  const [assigned] = await tx
    .select({ id: taskAssignees.id })
    .from(taskAssignees)
    .where(and(eq(taskAssignees.taskId, taskId), eq(taskAssignees.userId, actor.userId)))
    .limit(1);
  const own =
    Boolean(assigned) || task.createdBy === actor.userId || task.reporterId === actor.userId;
  const mayLog = gate.project.status !== "archived" && gate.can("project.task.update", own);
  return { task, project: gate.project, mayLog, gate };
}

// ---------- the timer ----------

export type RunningTimer = {
  id: string;
  startedAt: Date;
  taskId: string | null;
  taskNumber: number | null;
  taskTitle: string | null;
  projectName: string;
};

/** My running timer in this business, if any. Used by the app frame on every page. */
export async function loadRunningTimer(
  tx: Tx,
  orgId: string,
  userId: string,
): Promise<RunningTimer | null> {
  const [row] = await tx
    .select({
      id: timeEntries.id,
      startedAt: timeEntries.startedAt,
      taskId: timeEntries.taskId,
      taskNumber: tasks.number,
      taskTitle: tasks.title,
      projectName: projects.name,
    })
    .from(timeEntries)
    .innerJoin(projects, eq(projects.id, timeEntries.projectId))
    .leftJoin(tasks, eq(tasks.id, timeEntries.taskId))
    .where(
      and(
        eq(timeEntries.orgId, orgId),
        eq(timeEntries.userId, userId),
        isNotNull(timeEntries.startedAt),
        isNull(timeEntries.endedAt),
      ),
    )
    .limit(1);
  return row ? { ...row, startedAt: row.startedAt! } : null;
}

/** Stops my running timer (inside a transaction). Returns the minutes it recorded. */
async function stopRunning(tx: Tx, actor: Actor, orgId: string): Promise<number | null> {
  const running = await loadRunningTimer(tx, orgId, actor.userId);
  if (!running) return null;
  const now = new Date();
  const minutes = elapsedMinutes(running.startedAt, now);
  // a timer left running for days is cut at one day after it started
  const endedAt = new Date(
    Math.min(now.getTime(), running.startedAt.getTime() + MAX_ENTRY_MINUTES * 60000),
  );
  await tx
    .update(timeEntries)
    .set({ endedAt, minutes, updatedAt: now })
    .where(eq(timeEntries.id, running.id));
  await audit(tx, actor, orgId, "time.timer_stopped", running.id, { minutes });
  return minutes;
}

/** Starts a timer on a task. A timer already running is stopped first (one at a time). */
export async function startTimer(
  db: Db,
  actor: Actor,
  orgId: string,
  taskId: string,
): Promise<{ id: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { task, mayLog } = await taskForLogging(tx, actor, orgId, taskId);
    if (!mayLog) throw FORBIDDEN();
    await stopRunning(tx, actor, orgId);
    const now = new Date();
    const [row] = await tx
      .insert(timeEntries)
      .values({
        orgId,
        userId: actor.userId,
        projectId: task.projectId,
        taskId: task.id,
        entryDate: dateIn(now, await timeZoneOf(tx, orgId)),
        startedAt: now,
        // only projects charged by the hour bill time
        billable: (await billingOf(tx, orgId, task.projectId)).hourly,
      })
      .returning({ id: timeEntries.id });
    await audit(tx, actor, orgId, "time.timer_started", row!.id, { taskId });
    return { id: row!.id };
  });
}

/** Stops my running timer. Returns the minutes recorded, or null when nothing was running. */
export async function stopTimer(
  db: Db,
  actor: Actor,
  orgId: string,
): Promise<{ minutes: number } | null> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "project.task.read");
    const minutes = await stopRunning(tx, actor, orgId);
    return minutes === null ? null : { minutes };
  });
}

// ---------- typed-in entries ----------

const duration = z.preprocess(
  (v) => (typeof v === "number" ? v : parseEstimate(v == null ? null : String(v))),
  z
    .number("Write the time like 1h 30m, 1.5h or 90")
    .int()
    .min(1, "Enter how long you worked")
    .max(MAX_ENTRY_MINUTES, "One entry can be at most 24 hours"),
);
const flag = z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean());

const entryFields = {
  date: z.string().refine(isIsoDate, "Enter a valid date"),
  duration,
  note: optionalText(500),
  billable: flag,
};
export const timeEntryInput = z.object({ taskId: z.uuid("Choose a task"), ...entryFields });
export const timeEntryChangeInput = z.object(entryFields);

/** Today in the business's time zone, so a date in the future can be refused. */
async function assertNotFuture(tx: Tx, orgId: string, date: string) {
  const today = dateIn(new Date(), await timeZoneOf(tx, orgId));
  if (date > today) throw new AppError("VALIDATION", "You can't log time for a future day.");
}

/** Adds time I forgot to track ("2h on Tuesday"). */
export async function logTime(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
): Promise<{ id: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const data = parseInput(timeEntryInput, input);
    const { task, mayLog } = await taskForLogging(tx, actor, orgId, data.taskId);
    if (!mayLog) throw FORBIDDEN();
    await assertNotFuture(tx, orgId, data.date);
    const [row] = await tx
      .insert(timeEntries)
      .values({
        orgId,
        userId: actor.userId,
        projectId: task.projectId,
        taskId: task.id,
        entryDate: data.date,
        minutes: data.duration,
        note: data.note,
        billable: data.billable && (await billingOf(tx, orgId, task.projectId)).hourly,
      })
      .returning({ id: timeEntries.id });
    await audit(tx, actor, orgId, "time.logged", row!.id, {
      taskId: task.id,
      minutes: data.duration,
      date: data.date,
    });
    return { id: row!.id };
  });
}

/** My own entry, not running and not billed, on a project that is still open. */
async function loadMyEntryForChange(tx: Tx, actor: Actor, orgId: string, id: string) {
  await authorize(tx, actor, orgId, "project.task.read");
  const [entry] = isUuid(id)
    ? await tx
        .select({
          id: timeEntries.id,
          userId: timeEntries.userId,
          minutes: timeEntries.minutes,
          invoiceId: timeEntries.invoiceId,
          projectId: timeEntries.projectId,
          projectStatus: projects.status,
        })
        .from(timeEntries)
        .innerJoin(projects, eq(projects.id, timeEntries.projectId))
        .where(and(eq(timeEntries.id, id), eq(timeEntries.orgId, orgId)))
        .limit(1)
    : [];
  if (!entry || entry.userId !== actor.userId) throw NOT_FOUND();
  if (entry.invoiceId)
    throw new AppError("CONFLICT", "This time is on an invoice and can't change.");
  if (entry.minutes === null) throw new AppError("CONFLICT", "Stop the timer first.");
  if (entry.projectStatus === "archived")
    throw new AppError(
      "CONFLICT",
      "This project is archived. Restore it before changing its time.",
    );
  return entry;
}

export async function updateTimeEntry(
  db: Db,
  actor: Actor,
  orgId: string,
  id: string,
  input: unknown,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const data = parseInput(timeEntryChangeInput, input);
    const before = await loadMyEntryForChange(tx, actor, orgId, id);
    await assertNotFuture(tx, orgId, data.date);
    await tx
      .update(timeEntries)
      .set({
        entryDate: data.date,
        minutes: data.duration,
        note: data.note,
        billable: data.billable && (await billingOf(tx, orgId, before.projectId)).hourly,
        updatedAt: new Date(),
      })
      .where(eq(timeEntries.id, id));
    await audit(tx, actor, orgId, "time.changed", id, {
      minutes: data.duration,
      before: before.minutes,
    });
  });
}

export async function deleteTimeEntry(db: Db, actor: Actor, orgId: string, id: string) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const before = await loadMyEntryForChange(tx, actor, orgId, id);
    await tx.delete(timeEntries).where(eq(timeEntries.id, id));
    await audit(tx, actor, orgId, "time.deleted", id, { minutes: before.minutes });
  });
}

// ---------- lists ----------

export type TimeEntryRow = {
  id: string;
  date: string;
  /** null while the timer runs */
  minutes: number | null;
  startedAt: Date | null;
  note: string | null;
  billable: boolean;
  billed: boolean;
  person: Person;
  taskId: string | null;
  taskKey: string | null;
  taskTitle: string | null;
  projectId: string;
  projectName: string;
  /** May I change or delete it? (Mine, stopped, not billed, project open.) */
  canEdit: boolean;
};

const entryColumns = {
  id: timeEntries.id,
  date: timeEntries.entryDate,
  minutes: timeEntries.minutes,
  startedAt: timeEntries.startedAt,
  note: timeEntries.note,
  billable: timeEntries.billable,
  invoiceId: timeEntries.invoiceId,
  userId: timeEntries.userId,
  fullName: users.fullName,
  email: users.email,
  taskId: timeEntries.taskId,
  taskNumber: tasks.number,
  taskTitle: tasks.title,
  projectId: timeEntries.projectId,
  projectName: projects.name,
  projectStatus: projects.status,
};

type RawEntry = {
  id: string;
  date: string;
  minutes: number | null;
  startedAt: Date | null;
  note: string | null;
  billable: boolean;
  invoiceId: string | null;
  userId: string;
  fullName: string | null;
  email: string;
  taskId: string | null;
  taskNumber: number | null;
  taskTitle: string | null;
  projectId: string;
  projectName: string;
  projectStatus: string;
};

const toRow =
  (actor: Actor) =>
  (r: RawEntry): TimeEntryRow => ({
    id: r.id,
    date: r.date,
    minutes: r.minutes,
    startedAt: r.minutes === null ? r.startedAt : null,
    note: r.note,
    billable: r.billable,
    billed: r.invoiceId !== null,
    person: { userId: r.userId, name: displayName(r.fullName, r.email) },
    taskId: r.taskId,
    taskKey: r.taskNumber === null ? null : taskKey(r.taskNumber),
    taskTitle: r.taskTitle,
    projectId: r.projectId,
    projectName: r.projectName,
    canEdit:
      r.userId === actor.userId &&
      r.invoiceId === null &&
      r.minutes !== null &&
      r.projectStatus !== "archived",
  });

const entriesQuery = (tx: Tx) =>
  tx
    .select(entryColumns)
    .from(timeEntries)
    .innerJoin(users, eq(users.id, timeEntries.userId))
    .innerJoin(projects, eq(projects.id, timeEntries.projectId))
    .leftJoin(tasks, eq(tasks.id, timeEntries.taskId));

export type TaskTime = {
  entries: TimeEntryRow[];
  totalMinutes: number;
  estimateMinutes: number | null;
  /** May I log time on this task? */
  canLog: boolean;
  /** Is MY timer running on this task? */
  myTimerRunning: boolean;
  /** Is this project charged by the hour? (Shows the "Billable" choice.) */
  hourly: boolean;
  today: string;
};

/**
 * The time on one task. Everyone who can see the task sees the total; the entries list shows
 * everyone's time to people with project reports, otherwise only my own.
 */
export async function getTaskTime(
  db: Db,
  actor: Actor,
  orgId: string,
  taskId: string,
): Promise<TaskTime> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "project.task.read");
    const { task, mayLog, gate } = await taskForLogging(tx, actor, orgId, taskId);
    const seeAll = gate.can("project.report.read");
    const [est] = await tx
      .select({ estimate: tasks.estimateMinutes })
      .from(tasks)
      .where(eq(tasks.id, task.id));
    const [total] = await tx
      .select({ minutes: sql<number>`coalesce(sum(${timeEntries.minutes}), 0)::int` })
      .from(timeEntries)
      .where(eq(timeEntries.taskId, task.id));
    const rows = await entriesQuery(tx)
      .where(
        and(
          eq(timeEntries.taskId, task.id),
          seeAll ? undefined : eq(timeEntries.userId, actor.userId),
        ),
      )
      .orderBy(desc(timeEntries.entryDate), desc(timeEntries.createdAt))
      .limit(200);
    const running = await loadRunningTimer(tx, orgId, actor.userId);
    return {
      entries: rows.map(toRow(actor)),
      totalMinutes: total?.minutes ?? 0,
      estimateMinutes: est?.estimate ?? null,
      canLog: mayLog,
      myTimerRunning: running?.taskId === task.id,
      hourly: (await billingOf(tx, orgId, task.projectId)).hourly,
      today: dateIn(new Date(), await timeZoneOf(tx, orgId)),
    };
  });
}

/** Whose time may I see? "ALL", "PROJ" (projects I'm on) or only mine (null). */
async function reportScope(tx: Tx, actor: Actor, orgId: string): Promise<EffectiveScope | null> {
  return (await scopeOf(tx, actor, orgId, "project.report.read")) ?? null;
}

export type Timesheet = {
  weekStart: string;
  days: string[];
  today: string;
  /** Whose time this is: a person, or null for everyone I may see. */
  userId: string | null;
  projectId: string | null;
  entries: TimeEntryRow[];
  /** Minutes per day (same order as `days`). */
  dayTotals: number[];
  total: number;
  billableTotal: number;
  /** Totals per person (only when looking at several people). */
  byPerson: { person: Person; minutes: number }[];
  canSeeOthers: boolean;
  /** Show billable totals (the business charges by the hour, or some time is billable). */
  showBillable: boolean;
  people: Person[];
  projects: { id: string; name: string }[];
  /** Tasks I may log time on, for the "Log time" form. */
  myTasks: { id: string; label: string }[];
};

const timesheetInput = z.object({
  week: z.string().optional(),
  userId: z.string().optional(),
  projectId: z.string().optional(),
});

/**
 * One week of time. I always see my own; people with project reports see their team's (all of it
 * with ALL scope, the projects they are on with PROJ scope) and can filter by person and project.
 */
export async function getTimesheet(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
): Promise<Timesheet> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "project.task.read");
    const q = parseInput(timesheetInput, input ?? {});
    const today = dateIn(new Date(), await timeZoneOf(tx, orgId));
    const monday = weekStart(q.week && isIsoDate(q.week) ? q.week : today);
    const days = weekDays(monday);
    const scope = await reportScope(tx, actor, orgId);
    const mine = await myProjectIds(tx, orgId, actor.userId);
    const canSeeOthers = scope !== null;

    // whose time: "me" by default, "all" or a person when allowed
    let userId: string | null = actor.userId;
    if (canSeeOthers && q.userId === "all") userId = null;
    else if (canSeeOthers && q.userId && isUuid(q.userId)) userId = q.userId;
    const projectId = q.projectId && isUuid(q.projectId) ? q.projectId : null;

    const filters = [
      eq(timeEntries.orgId, orgId),
      gte(timeEntries.entryDate, days[0]!),
      lte(timeEntries.entryDate, days[6]!),
    ];
    if (userId) filters.push(eq(timeEntries.userId, userId));
    if (projectId) filters.push(eq(timeEntries.projectId, projectId));
    // other people's time only on projects my report scope covers
    if (scope !== "ALL") {
      const visible = scope === null ? [] : mine;
      filters.push(
        visible.length
          ? or(eq(timeEntries.userId, actor.userId), inArray(timeEntries.projectId, visible))!
          : eq(timeEntries.userId, actor.userId),
      );
    }
    const rows = await entriesQuery(tx)
      .where(and(...filters))
      .orderBy(asc(timeEntries.entryDate), asc(timeEntries.createdAt))
      .limit(2000);
    const entries = rows.map(toRow(actor));
    const now = Date.now();
    const minutesOf = (e: TimeEntryRow) =>
      e.minutes ?? (e.startedAt ? elapsedMinutes(e.startedAt, new Date(now)) : 0);
    const dayTotals = days.map((d) =>
      entries.filter((e) => e.date === d).reduce((s, e) => s + minutesOf(e), 0),
    );
    const byPersonMap = new Map<string, { person: Person; minutes: number }>();
    for (const e of entries) {
      const p = byPersonMap.get(e.person.userId) ?? { person: e.person, minutes: 0 };
      p.minutes += minutesOf(e);
      byPersonMap.set(e.person.userId, p);
    }

    // filter options
    const people = canSeeOthers
      ? (
          await tx
            .select({ userId: users.id, fullName: users.fullName, email: users.email })
            .from(projectMembers)
            .innerJoin(users, eq(users.id, projectMembers.userId))
            .where(
              and(
                eq(projectMembers.orgId, orgId),
                scope === "ALL"
                  ? undefined
                  : inArray(projectMembers.projectId, mine.length ? mine : [orgId]),
              ),
            )
            .groupBy(users.id, users.fullName, users.email)
        )
          .map((u) => ({ userId: u.userId, name: displayName(u.fullName, u.email) }))
          .sort((a, b) => a.name.localeCompare(b.name))
      : [];
    const projectScope = await scopeOf(tx, actor, orgId, "project.project.read");
    const projectRows = await tx
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(
        and(
          eq(projects.orgId, orgId),
          projectScope === "ALL" ? undefined : inArray(projects.id, mine.length ? mine : [orgId]),
        ),
      )
      .orderBy(asc(projects.name));
    const myTasks = await loggableTasks(tx, actor, orgId);
    const [org] = await tx
      .select({ billing: organizations.timeBilling })
      .from(organizations)
      .where(eq(organizations.id, orgId));

    return {
      weekStart: monday,
      days,
      today,
      userId,
      projectId,
      entries,
      dayTotals,
      total: dayTotals.reduce((a, b) => a + b, 0),
      billableTotal: entries.filter((e) => e.billable).reduce((s, e) => s + minutesOf(e), 0),
      byPerson: [...byPersonMap.values()].sort((a, b) => b.minutes - a.minutes),
      canSeeOthers,
      showBillable: org?.billing === "hourly" || entries.some((e) => e.billable),
      people,
      projects: projectRows,
      myTasks,
    };
  });
}

/** Open tasks in open projects that I may log time on: my tasks first. */
async function loggableTasks(tx: Tx, actor: Actor, orgId: string) {
  const updateScope = await scopeOf(tx, actor, orgId, "project.task.update");
  if (!updateScope) return [];
  const mine = await myProjectIds(tx, orgId, actor.userId);
  const rows = await tx
    .select({
      id: tasks.id,
      number: tasks.number,
      title: tasks.title,
      projectId: tasks.projectId,
      projectName: projects.name,
      createdBy: tasks.createdBy,
      reporterId: tasks.reporterId,
      assigned: sql<boolean>`exists (select 1 from ${taskAssignees} ta where ta.task_id = ${tasks.id} and ta.user_id = ${actor.userId})`,
    })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(
      and(
        eq(tasks.orgId, orgId),
        sql`${projects.status} <> 'archived'`,
        sql`${tasks.status} <> 'done'`,
      ),
    )
    .orderBy(asc(projects.name), asc(tasks.number))
    .limit(1000);
  return rows
    .filter((t) => {
      const own = t.assigned || t.createdBy === actor.userId || t.reporterId === actor.userId;
      return scopeCovers(updateScope, {
        isProjectMember: mine.includes(t.projectId),
        isOwnRecord: own,
      });
    })
    .sort((a, b) => Number(b.assigned) - Number(a.assigned))
    .map((t) => ({ id: t.id, label: `${t.projectName} · ${taskKey(t.number)} ${t.title}` }));
}

/** Minutes I logged this week (Monday to today), for the home page. */
export async function myWeekMinutes(db: Db, actor: Actor, orgId: string): Promise<number> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const today = dateIn(new Date(), await timeZoneOf(tx, orgId));
    const [row] = await tx
      .select({ minutes: sql<number>`coalesce(sum(${timeEntries.minutes}), 0)::int` })
      .from(timeEntries)
      .where(
        and(
          eq(timeEntries.orgId, orgId),
          eq(timeEntries.userId, actor.userId),
          gte(timeEntries.entryDate, weekStart(today)),
        ),
      );
    return row?.minutes ?? 0;
  });
}

// ---------- a project's time, rates and billing ----------

export type ProjectTime = {
  totalMinutes: number;
  billableMinutes: number;
  unbilledMinutes: number;
  estimateMinutes: number;
  byPerson: {
    person: Person;
    minutes: number;
    unbilledMinutes: number;
    /** This person's own rate on the project, if set (only with `canSeeMoney`). */
    rate: string | null;
  }[];
  byTask: {
    taskId: string | null;
    label: string;
    minutes: number;
    estimateMinutes: number | null;
  }[];
  recent: TimeEntryRow[];
  /** Everyone on the project and their own rate (only with `canSeeMoney`, else empty). */
  memberRates: { person: Person; rate: string | null }[];
  currency: string;
  /** The project's hourly rate (only with `canSeeMoney`). */
  rate: string | null;
  /** What the unbilled billable time is worth (only with `canSeeMoney`). */
  unbilledValue: string | null;
  /** Unbilled billable time with no rate set (it can't be billed until a rate is set). */
  unratedMinutes: number;
  canSeeAll: boolean;
  canSeeMoney: boolean;
  canSetRates: boolean;
  canBill: boolean;
  hasClient: boolean;
  /** Is this project charged by the hour? When not, rates and billing are hidden. */
  hourly: boolean;
  /** The project's own choice (null = the business's usual way) and the business's usual way. */
  billingMethod: "hourly" | "fixed" | null;
  businessBilling: "hourly" | "fixed";
  /** May I change how this project is charged? */
  canChangeBilling: boolean;
};

/**
 * The project's Time tab. People with project reports see everyone's time; others see their own.
 * Money (rates, unbilled value) only for people who see the project budget.
 */
export async function getProjectTime(
  db: Db,
  actor: Actor,
  orgId: string,
  projectId: string,
): Promise<ProjectTime> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { project, can } = await authorizeProject(
      tx,
      actor,
      orgId,
      projectId,
      "project.project.read",
    );
    const canSeeAll = can("project.report.read") || can("project.budget.read");
    const canSeeMoney = can("project.budget.read");
    const currency = await baseCurrency(tx, orgId);
    const who = canSeeAll ? undefined : eq(timeEntries.userId, actor.userId);
    const rateSql = sql<
      string | null
    >`coalesce(${projectMembers.hourlyRateMinor}, ${projects.hourlyRateMinor})`;

    const people = await tx
      .select({
        userId: users.id,
        fullName: users.fullName,
        email: users.email,
        minutes: sql<number>`coalesce(sum(${timeEntries.minutes}), 0)::int`,
        unbilled: sql<number>`coalesce(sum(${timeEntries.minutes}) filter (where ${timeEntries.billable} and ${timeEntries.invoiceId} is null), 0)::int`,
        ownRate: sql<string | null>`max(${projectMembers.hourlyRateMinor})::text`,
        value: sql<string>`coalesce(sum(round(${timeEntries.minutes}::numeric * ${rateSql} / 60)) filter (where ${timeEntries.billable} and ${timeEntries.invoiceId} is null), 0)::text`,
        unrated: sql<number>`coalesce(sum(${timeEntries.minutes}) filter (where ${timeEntries.billable} and ${timeEntries.invoiceId} is null and ${rateSql} is null), 0)::int`,
      })
      .from(timeEntries)
      .innerJoin(users, eq(users.id, timeEntries.userId))
      .innerJoin(projects, eq(projects.id, timeEntries.projectId))
      .leftJoin(
        projectMembers,
        and(
          eq(projectMembers.projectId, timeEntries.projectId),
          eq(projectMembers.userId, timeEntries.userId),
        ),
      )
      .where(and(eq(timeEntries.projectId, projectId), isNotNull(timeEntries.minutes), who))
      .groupBy(users.id, users.fullName, users.email);

    const [totals] = await tx
      .select({
        total: sql<number>`coalesce(sum(${timeEntries.minutes}), 0)::int`,
        billable: sql<number>`coalesce(sum(${timeEntries.minutes}) filter (where ${timeEntries.billable}), 0)::int`,
      })
      .from(timeEntries)
      .where(and(eq(timeEntries.projectId, projectId), who));

    const taskRows = await tx
      .select({
        taskId: tasks.id,
        number: tasks.number,
        title: tasks.title,
        estimate: tasks.estimateMinutes,
        minutes: sql<number>`coalesce((select sum(te.minutes) from ${timeEntries} te where te.task_id = "tasks"."id"${canSeeAll ? sql`` : sql` and te.user_id = ${actor.userId}`}), 0)::int`,
      })
      .from(tasks)
      .where(eq(tasks.projectId, projectId))
      .orderBy(asc(tasks.number));
    const [noTask] = await tx
      .select({ minutes: sql<number>`coalesce(sum(${timeEntries.minutes}), 0)::int` })
      .from(timeEntries)
      .where(and(eq(timeEntries.projectId, projectId), isNull(timeEntries.taskId), who));

    const recent = await entriesQuery(tx)
      .where(and(eq(timeEntries.projectId, projectId), who))
      .orderBy(desc(timeEntries.entryDate), desc(timeEntries.createdAt))
      .limit(20);

    const memberRows = canSeeMoney
      ? await tx
          .select({
            userId: users.id,
            fullName: users.fullName,
            email: users.email,
            rate: sql<string | null>`${projectMembers.hourlyRateMinor}::text`,
          })
          .from(projectMembers)
          .innerJoin(users, eq(users.id, projectMembers.userId))
          .where(eq(projectMembers.projectId, projectId))
      : [];
    const money = (minor: string | null) =>
      minor === null ? null : Money.of(BigInt(minor), currency).toDecimalString();
    const unbilledMinutes = people.reduce((s, p) => s + p.unbilled, 0);
    const unbilledValueMinor = people.reduce((s, p) => s + BigInt(p.value), 0n);
    const billing = await billingOf(tx, orgId, projectId);
    const canBill =
      billing.hourly &&
      canSeeMoney &&
      can("finance.invoice.create") &&
      project.status !== "archived";
    return {
      totalMinutes: totals?.total ?? 0,
      billableMinutes: totals?.billable ?? 0,
      unbilledMinutes,
      estimateMinutes: taskRows.reduce((s, t) => s + (t.estimate ?? 0), 0),
      byPerson: people
        .map((p) => ({
          person: { userId: p.userId, name: displayName(p.fullName, p.email) },
          minutes: p.minutes,
          unbilledMinutes: p.unbilled,
          rate: canSeeMoney ? money(p.ownRate) : null,
        }))
        .sort((a, b) => b.minutes - a.minutes),
      byTask: [
        ...taskRows
          .filter((t) => t.minutes > 0 || t.estimate)
          .map((t) => ({
            taskId: t.taskId,
            label: `${taskKey(t.number)} ${t.title}`,
            minutes: t.minutes,
            estimateMinutes: t.estimate,
          })),
        ...((noTask?.minutes ?? 0) > 0
          ? [
              {
                taskId: null,
                label: "Deleted tasks",
                minutes: noTask!.minutes,
                estimateMinutes: null,
              },
            ]
          : []),
      ],
      recent: recent.map(toRow(actor)),
      memberRates: memberRows
        .map((m) => ({
          person: { userId: m.userId, name: displayName(m.fullName, m.email) },
          rate: money(m.rate),
        }))
        .sort((a, b) => a.person.name.localeCompare(b.person.name)),
      currency,
      rate: canSeeMoney ? money(project.hourlyRateMinor?.toString() ?? null) : null,
      unbilledValue: canSeeMoney ? money(unbilledValueMinor.toString()) : null,
      unratedMinutes: people.reduce((s, p) => s + p.unrated, 0),
      canSeeAll,
      canSeeMoney,
      canSetRates: billing.hourly && can("project.budget.update") && project.status !== "archived",
      hourly: billing.hourly,
      billingMethod: billing.project,
      businessBilling: billing.business,
      canChangeBilling: can("project.budget.update") && project.status !== "archived",
      canBill,
      hasClient: project.clientId !== null,
    };
  });
}

const optionalRate = z.preprocess(
  (v) => (v === "" || v === undefined || v === null ? null : String(v).replace(/,/g, "").trim()),
  z
    .string()
    .regex(/^\d{1,9}(\.\d{1,2})?$/, "Write the rate like 4500 or 4500.00")
    .nullable(),
);
const ratesInput = z.object({
  rate: optionalRate,
  /** userId → that person's own rate ("" = use the project's rate) */
  people: z.record(z.string(), optionalRate).default({}),
});

/** Sets the project's hourly rate and, optionally, people's own rates on it. */
export async function setProjectRates(
  db: Db,
  actor: Actor,
  orgId: string,
  projectId: string,
  input: unknown,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { project } = await authorizeProject(
      tx,
      actor,
      orgId,
      projectId,
      "project.budget.update",
    );
    if (project.status === "archived")
      throw new AppError("CONFLICT", "This project is archived. Restore it first.");
    const data = parseInput(ratesInput, input);
    const currency = await baseCurrency(tx, orgId);
    const minor = (v: string | null) => (v === null ? null : Money.parse(v, currency).minor);
    await tx
      .update(projects)
      .set({ hourlyRateMinor: minor(data.rate), updatedAt: new Date() })
      .where(eq(projects.id, projectId));
    for (const [userId, rate] of Object.entries(data.people)) {
      if (!isUuid(userId)) continue;
      await tx
        .update(projectMembers)
        .set({ hourlyRateMinor: minor(rate) })
        .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)));
    }
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "project.rates_changed",
      entityType: "project",
      entityId: projectId,
      data: { rate: data.rate, people: data.people },
    });
  });
}

/** How one project is charged: "hourly", "fixed", or "" for the business's usual way. */
export async function setProjectBillingMethod(
  db: Db,
  actor: Actor,
  orgId: string,
  projectId: string,
  method: unknown,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { project } = await authorizeProject(
      tx,
      actor,
      orgId,
      projectId,
      "project.budget.update",
    );
    if (project.status === "archived")
      throw new AppError("CONFLICT", "This project is archived. Restore it first.");
    const value = parseInput(
      z.preprocess(
        (v) => (v === "" || v == null ? null : v),
        z.enum(["hourly", "fixed"], "Choose how this project is charged").nullable(),
      ),
      method,
    );
    await tx
      .update(projects)
      .set({ billingMethod: value, updatedAt: new Date() })
      .where(eq(projects.id, projectId));
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "project.billing_method_changed",
      entityType: "project",
      entityId: projectId,
      data: { method: value ?? "business default" },
    });
  });
}

const billInput = z.object({
  dueDate: z.iso.date("Enter a valid due date"),
  template: z.preprocess((v) => (typeof v === "string" ? v.trim() : ""), z.string().max(40)),
  /** Tax % for the lines ("" = none, "18" for VAT). */
  taxRate: z.preprocess((v) => (v == null ? "" : String(v).trim()), z.string().max(6)),
});

/**
 * Turns the project's unbilled billable time into a DRAFT invoice for its client: one line per
 * task (and rate), hours × hourly rate. The time is marked billed at once, so it can't be billed
 * twice; deleting the draft or voiding the invoice frees it again.
 */
export async function billProjectTime(
  db: Db,
  actor: Actor,
  orgId: string,
  projectId: string,
  input: unknown,
): Promise<{ invoiceId: string; minutes: number }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { project, can } = await authorizeProject(
      tx,
      actor,
      orgId,
      projectId,
      "finance.invoice.create",
    );
    if (!can("project.budget.read")) throw FORBIDDEN();
    if (project.status === "archived")
      throw new AppError("CONFLICT", "This project is archived. Restore it first.");
    if (!(await billingOf(tx, orgId, projectId)).hourly)
      throw new AppError(
        "CONFLICT",
        "This project isn't charged by the hour. Change that in its Time tab first.",
      );
    if (!project.clientId)
      throw new AppError("VALIDATION", "Choose a client for this project before billing its time.");
    const data = parseInput(billInput, input);

    // lock the unbilled entries so two people can't bill the same time at once
    const entries = await tx
      .select({
        id: timeEntries.id,
        minutes: timeEntries.minutes,
        taskId: timeEntries.taskId,
        taskNumber: tasks.number,
        taskTitle: tasks.title,
        userId: timeEntries.userId,
        fullName: users.fullName,
        email: users.email,
        rate: sql<
          string | null
        >`coalesce(${projectMembers.hourlyRateMinor}, ${projects.hourlyRateMinor})::text`,
      })
      .from(timeEntries)
      .innerJoin(projects, eq(projects.id, timeEntries.projectId))
      .innerJoin(users, eq(users.id, timeEntries.userId))
      .leftJoin(tasks, eq(tasks.id, timeEntries.taskId))
      .leftJoin(
        projectMembers,
        and(
          eq(projectMembers.projectId, timeEntries.projectId),
          eq(projectMembers.userId, timeEntries.userId),
        ),
      )
      .where(
        and(
          eq(timeEntries.projectId, projectId),
          eq(timeEntries.billable, true),
          isNull(timeEntries.invoiceId),
          isNotNull(timeEntries.minutes),
        ),
      )
      .orderBy(asc(tasks.number), asc(timeEntries.entryDate))
      .for("update", { of: timeEntries });
    if (entries.length === 0) throw new AppError("CONFLICT", "There is no unbilled time to bill.");
    const unrated = entries.filter((e) => e.rate === null);
    if (unrated.length > 0) {
      const names = [...new Set(unrated.map((e) => displayName(e.fullName, e.email)))].join(", ");
      throw new AppError(
        "VALIDATION",
        `Set an hourly rate for this project (or for ${names}) before billing.`,
      );
    }

    // one line per task and rate
    const currency = await baseCurrency(tx, orgId);
    type Group = { label: string; rate: bigint; minutes: number; people: Set<string> };
    const groups = new Map<string, Group>();
    for (const e of entries) {
      const key = `${e.taskId ?? "-"}|${e.rate}`;
      const g = groups.get(key) ?? {
        label:
          e.taskNumber !== null
            ? `${taskKey(e.taskNumber)} ${e.taskTitle}`
            : `${project.name}: other work`,
        rate: BigInt(e.rate!),
        minutes: 0,
        people: new Set<string>(),
      };
      g.minutes += e.minutes!;
      g.people.add(displayName(e.fullName, e.email));
      groups.set(key, g);
    }
    const labelCount = new Map<string, number>();
    for (const g of groups.values()) labelCount.set(g.label, (labelCount.get(g.label) ?? 0) + 1);
    const lines = priceLines(
      [...groups.values()].map((g) => ({
        description:
          `${g.label}${(labelCount.get(g.label) ?? 0) > 1 ? ` (${[...g.people].join(", ")})` : ""} · ${formatEstimate(g.minutes)}`.slice(
            0,
            300,
          ),
        quantity: (hoursHundredths(g.minutes) / 100).toFixed(2),
        unitPrice: Money.of(g.rate, currency).toDecimalString(),
        taxRate: data.taxRate,
      })),
    );
    const totals = invoiceTotals(lines.map((l) => l.amounts));
    const template = await chooseTemplate(tx, orgId, data.template);
    const minutes = entries.reduce((s, e) => s + e.minutes!, 0);
    const [inv] = await tx
      .insert(invoices)
      .values({
        orgId,
        contactId: project.clientId,
        projectId,
        dueDate: data.dueDate,
        template,
        notes: `Time worked on ${project.name}: ${formatEstimate(minutes)}.`,
        currency,
        subtotalMinor: totals.subtotal,
        taxMinor: totals.tax,
        totalMinor: totals.total,
        createdBy: actor.userId,
      })
      .returning({ id: invoices.id });
    await insertLines(tx, orgId, inv!.id, lines);
    await tx
      .update(timeEntries)
      .set({ invoiceId: inv!.id, updatedAt: new Date() })
      .where(
        inArray(
          timeEntries.id,
          entries.map((e) => e.id),
        ),
      );
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "finance.invoice_created",
      entityType: "invoice",
      entityId: inv!.id,
      data: {
        from: "time",
        projectId,
        minutes,
        entries: entries.length,
        total: Money.of(totals.total, currency).toDecimalString(),
        currency,
      },
    });
    return { invoiceId: inv!.id, minutes };
  });
}

/** Value of minutes at a rate, as a decimal string (for showing). */
export const timeValue = (minutes: number, rateMinor: bigint, currency: string) =>
  Money.of(timeValueMinor(minutes, rateMinor), currency).toDecimalString();
