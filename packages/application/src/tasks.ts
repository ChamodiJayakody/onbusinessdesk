import {
  auditEvents,
  memberships,
  projectMembers,
  projects,
  taskAssignees,
  taskComments,
  tasks,
  timeEntries,
  users,
  withTenant,
  type Db,
  type Tx,
} from "@obd/db";
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  TASK_TAGS,
  displayName,
  parseEstimate,
  scopeCovers,
} from "@obd/domain";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { authorize } from "./authorization";
import { AppError } from "./errors";
import { emitEvent } from "./webhooks";
import { nameOf, notify } from "./notifications";
import { isUuid, optionalDate, optionalUuid, parseInput } from "./input";
import type { Actor } from "./organizations";
import { authorizeProject } from "./project-access";

// ---------- input ----------

const emptyToNull = (v: unknown) => (v === "" || v === undefined ? null : v);

const taskFields = {
  title: z.string().trim().min(2, "Task title is too short").max(200, "Task title is too long"),
  description: z.preprocess(
    emptyToNull,
    z
      .string()
      .trim()
      .max(20000, "The description is too long (20,000 characters at most)")
      .nullable(),
  ),
  status: z.enum(TASK_STATUSES, "Choose a valid status").default("todo"),
  priority: z.enum(TASK_PRIORITIES, "Choose a valid priority").default("medium"),
  tag: z.preprocess(emptyToNull, z.enum(TASK_TAGS, "Choose Dev or QA").nullable()).default(null),
  progress: z.preprocess(
    (v) => (v === "" || v === undefined || v === null ? 0 : Number(v)),
    z.number().int("Progress is a whole number").min(0).max(100, "Progress is 0 to 100"),
  ),
  /** Minutes, or text like "1.5h" / "2h 30m". */
  estimate: z.preprocess(
    (v) => (typeof v === "number" ? v : parseEstimate(v == null ? null : String(v))),
    z
      .number("Write the estimate like 2h 30m, 1.5h or 90")
      .int()
      .min(0)
      .max(100000, "That estimate is too long")
      .nullable(),
  ),
  dueDate: optionalDate,
  reporterId: optionalUuid,
  assigneeIds: z
    .preprocess(
      (v) => (v == null ? [] : Array.isArray(v) ? v.filter((x) => x !== "") : [v]),
      z.array(z.uuid("Choose people from the list")).max(20, "Twenty people at most"),
    )
    .transform((ids) => [...new Set(ids)]),
};
export const taskInput = z.object(taskFields);
export type TaskInput = z.output<typeof taskInput>;

// ---------- rules ----------

const FORBIDDEN = () => new AppError("FORBIDDEN", "You don't have permission to do that.");
const NOT_FOUND = () => new AppError("NOT_FOUND", "Task not found.");

/** "Own" task = you are on it, you reported it, or you created it (the OWN scope). */
const isOwn = (
  task: { createdBy: string; reporterId: string | null },
  assigneeIds: readonly string[],
  actor: Actor,
) =>
  assigneeIds.includes(actor.userId) ||
  task.createdBy === actor.userId ||
  task.reporterId === actor.userId;

/**
 * Who may be put on a task. People with `project.task.assign` can pick anyone on the project.
 * Everyone else may only add or remove themselves.
 */
function assertAssigneeChangeAllowed(
  canAssign: boolean,
  actor: Actor,
  current: readonly string[],
  next: readonly string[],
) {
  if (canAssign) return;
  const changed = [
    ...next.filter((id) => !current.includes(id)),
    ...current.filter((id) => !next.includes(id)),
  ];
  if (changed.some((id) => id !== actor.userId)) {
    throw new AppError("FORBIDDEN", "You can only add or remove yourself on a task.");
  }
}

/**
 * Assignees and the reporter must be on the project, otherwise they couldn't see the task.
 * People who manage the project's people (`canAddPeople`) can pick anyone active in the business:
 * whoever isn't on the project yet is added to it, and that is recorded in the audit log.
 */
async function ensurePeopleOnProject(
  tx: Tx,
  actor: Actor,
  orgId: string,
  projectId: string,
  userIds: readonly string[],
  canAddPeople: boolean,
) {
  const wanted = [...new Set(userIds)];
  if (wanted.length === 0) return;
  const onProject = new Set(
    (
      await tx
        .select({ userId: projectMembers.userId })
        .from(projectMembers)
        .where(
          and(
            eq(projectMembers.orgId, orgId),
            eq(projectMembers.projectId, projectId),
            inArray(projectMembers.userId, wanted),
          ),
        )
    ).map((r) => r.userId),
  );
  const missing = wanted.filter((id) => !onProject.has(id));
  if (missing.length === 0) return;
  if (!canAddPeople) {
    throw new AppError(
      "VALIDATION",
      "Add that person to the project before putting them on a task.",
    );
  }
  const active = await tx
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(
      and(
        eq(memberships.orgId, orgId),
        inArray(memberships.userId, missing),
        eq(memberships.status, "active"),
      ),
    );
  if (active.length !== missing.length) {
    throw new AppError("VALIDATION", "Choose active members of this business.");
  }
  await tx
    .insert(projectMembers)
    .values(missing.map((userId) => ({ orgId, projectId, userId })))
    .onConflictDoNothing();
  await tx.insert(auditEvents).values(
    missing.map((userId) => ({
      orgId,
      actorType: "user" as const,
      actorUserId: actor.userId,
      action: "project.member_added",
      entityType: "project",
      entityId: projectId,
      data: { userId, reason: "assigned to a task" },
    })),
  );
}

function assertProjectOpen(project: { status: string }) {
  if (project.status === "archived") {
    throw new AppError(
      "CONFLICT",
      "This project is archived. Restore it before changing its tasks.",
    );
  }
}

async function assigneesOf(tx: Tx, taskId: string): Promise<string[]> {
  const rows = await tx
    .select({ userId: taskAssignees.userId })
    .from(taskAssignees)
    .where(eq(taskAssignees.taskId, taskId));
  return rows.map((r) => r.userId);
}

/**
 * Loads a task and the gate for its project.
 * People outside the business always get "forbidden". Members who can't see the task get
 * "not found", whether or not it exists, so nothing is revealed either way.
 */
async function loadTask(tx: Tx, actor: Actor, orgId: string, taskId: string) {
  await authorize(tx, actor, orgId, "project.task.read");
  const [task] = isUuid(taskId)
    ? await tx
        .select()
        .from(tasks)
        .where(and(eq(tasks.id, taskId), eq(tasks.orgId, orgId)))
        .limit(1)
    : [];
  if (!task) throw NOT_FOUND();
  const gate = await authorizeProject(
    tx,
    actor,
    orgId,
    task.projectId,
    "project.project.read",
  ).catch((e) => {
    throw e instanceof AppError ? NOT_FOUND() : e;
  });
  if (!gate.can("project.task.read")) throw NOT_FOUND();
  const assigneeIds = await assigneesOf(tx, taskId);
  return { task, assigneeIds, own: isOwn(task, assigneeIds, actor), ...gate };
}

/** The next task number in this business. The lock makes two tasks created at once get 2 numbers. */
async function nextTaskNumber(tx: Tx, orgId: string): Promise<number> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`tasks:${orgId}`}))`);
  const [row] = await tx
    .select({ n: sql<number>`coalesce(max(${tasks.number}), 0) + 1` })
    .from(tasks)
    .where(eq(tasks.orgId, orgId));
  return Number(row?.n ?? 1);
}

const completedAtFor = (status: string, before: Date | null) =>
  status === "done" ? (before ?? new Date()) : null;

// ---------- create / update / delete ----------

export async function createTask(
  db: Db,
  actor: Actor,
  orgId: string,
  projectId: string,
  input: unknown,
  opts: { parentTaskId?: string } = {},
): Promise<{ id: string; number: number }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { project, can } = await authorizeProject(
      tx,
      actor,
      orgId,
      projectId,
      "project.task.create",
    );
    const data = parseInput(taskInput, input);
    assertProjectOpen(project);
    if (opts.parentTaskId) {
      // a sub-task: of a task in the same project, and only one level deep
      const [parent] = isUuid(opts.parentTaskId)
        ? await tx
            .select({ parentTaskId: tasks.parentTaskId })
            .from(tasks)
            .where(
              and(
                eq(tasks.id, opts.parentTaskId),
                eq(tasks.orgId, orgId),
                eq(tasks.projectId, projectId),
              ),
            )
        : [];
      if (!parent) throw NOT_FOUND();
      if (parent.parentTaskId)
        throw new AppError("VALIDATION", "A sub-task can't have sub-tasks of its own.");
    }
    assertAssigneeChangeAllowed(can("project.task.assign"), actor, [], data.assigneeIds);
    const reporterId = data.reporterId ?? actor.userId;
    await ensurePeopleOnProject(
      tx,
      actor,
      orgId,
      projectId,
      [...data.assigneeIds, ...(data.reporterId ? [data.reporterId] : [])],
      can("project.member.manage"),
    );

    const number = await nextTaskNumber(tx, orgId);
    const { assigneeIds, estimate, ...fields } = data;
    const [task] = await tx
      .insert(tasks)
      .values({
        orgId,
        projectId,
        number,
        ...fields,
        parentTaskId: opts.parentTaskId ?? null,
        estimateMinutes: estimate,
        reporterId,
        completedAt: completedAtFor(fields.status, null),
        createdBy: actor.userId,
      })
      .returning({ id: tasks.id });
    if (assigneeIds.length) {
      await tx
        .insert(taskAssignees)
        .values(assigneeIds.map((userId) => ({ orgId, taskId: task!.id, userId })));
    }
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "task.created",
      entityType: "task",
      entityId: task!.id,
      data: {
        number,
        title: data.title,
        projectId,
        assigneeIds,
        ...(opts.parentTaskId ? { parentTaskId: opts.parentTaskId } : {}),
      },
    });
    if (assigneeIds.length)
      await notify(tx, orgId, actor.userId, assigneeIds, {
        kind: "task_assigned",
        title: `${await nameOf(tx, actor.userId)} gave you a task: ${data.title}`,
        body: project.name,
        href: `/dashboard/tasks/${task!.id}`,
      });
    await emitEvent(tx, orgId, "task.created", {
      id: task!.id,
      number,
      title: data.title,
      status: fields.status,
      dueDate: fields.dueDate,
      projectId,
      parentTaskId: opts.parentTaskId ?? null,
      assigneeIds,
    });
    return { id: task!.id, number };
  });
}

/** Adds a sub-task to a task: same project, same rules as any new task. */
export async function createSubTask(
  db: Db,
  actor: Actor,
  orgId: string,
  parentTaskId: string,
  input: unknown,
): Promise<{ id: string; number: number }> {
  const projectId = await withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { task } = await loadTask(tx, actor, orgId, parentTaskId);
    return task.projectId;
  });
  return createTask(db, actor, orgId, projectId, input, { parentTaskId });
}

/** The sub-tasks of one task, open first. */
export async function listSubTasks(
  db: Db,
  actor: Actor,
  orgId: string,
  parentTaskId: string,
): Promise<{ tasks: TaskRow[]; canCreate: boolean }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { task, project, can } = await loadTask(tx, actor, orgId, parentTaskId);
    const rows = await tx
      .select(rowColumns)
      .from(tasks)
      .innerJoin(projects, eq(projects.id, tasks.projectId))
      .where(and(eq(tasks.orgId, orgId), eq(tasks.parentTaskId, parentTaskId)))
      .orderBy(sql`${tasks.status} = 'done'`, asc(tasks.createdAt));
    return {
      tasks: await decorate(tx, actor, rows, (_r, own) => can("project.task.update", own)),
      canCreate: !task.parentTaskId && project.status !== "archived" && can("project.task.create"),
    };
  });
}

export async function updateTask(
  db: Db,
  actor: Actor,
  orgId: string,
  taskId: string,
  input: unknown,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const {
      task,
      assigneeIds: before,
      own,
      project,
      can,
    } = await loadTask(tx, actor, orgId, taskId);
    if (!can("project.task.update", own)) throw FORBIDDEN();
    const data = parseInput(taskInput, input);
    assertProjectOpen(project);
    assertAssigneeChangeAllowed(can("project.task.assign"), actor, before, data.assigneeIds);
    const added = data.assigneeIds.filter((id) => !before.includes(id));
    const reporterChanged = (data.reporterId ?? task.reporterId) !== task.reporterId;
    await ensurePeopleOnProject(
      tx,
      actor,
      orgId,
      task.projectId,
      [...added, ...(reporterChanged && data.reporterId ? [data.reporterId] : [])],
      can("project.member.manage"),
    );

    const { assigneeIds, estimate, reporterId, ...fields } = data;
    await tx
      .update(tasks)
      .set({
        ...fields,
        estimateMinutes: estimate,
        reporterId: reporterId ?? task.reporterId,
        // finishing a task fills its progress bar
        progress: fields.status === "done" ? 100 : fields.progress,
        completedAt: completedAtFor(fields.status, task.completedAt),
        updatedAt: new Date(),
      })
      .where(eq(tasks.id, taskId));
    const removed = before.filter((id) => !assigneeIds.includes(id));
    if (removed.length) {
      await tx
        .delete(taskAssignees)
        .where(and(eq(taskAssignees.taskId, taskId), inArray(taskAssignees.userId, removed)));
    }
    if (added.length) {
      await tx.insert(taskAssignees).values(added.map((userId) => ({ orgId, taskId, userId })));
    }
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "task.updated",
      entityType: "task",
      entityId: taskId,
      data: {
        status: { from: task.status, to: fields.status },
        assignees: { added, removed },
      },
    });
    if (added.length)
      await notify(tx, orgId, actor.userId, added, {
        kind: "task_assigned",
        title: `${await nameOf(tx, actor.userId)} gave you a task: ${fields.title}`,
        body: project.name,
        href: `/dashboard/tasks/${taskId}`,
      });
    if (fields.status === "in_review" && task.status !== "in_review")
      await notifyReview(
        tx,
        orgId,
        actor.userId,
        reporterId ?? task.reporterId,
        taskId,
        fields.title,
      );
    if (fields.status === "done" && task.status !== "done")
      await emitEvent(tx, orgId, "task.completed", {
        id: taskId,
        title: fields.title,
        projectId: task.projectId,
      });
  });
}

/** A task moved to In review: its reporter (who checks it) is told. */
async function notifyReview(
  tx: Tx,
  orgId: string,
  actorId: string,
  reporterId: string | null,
  taskId: string,
  title: string,
) {
  if (!reporterId) return;
  await notify(tx, orgId, actorId, [reporterId], {
    kind: "task_review",
    title: `Ready for your review: ${title}`,
    body: `${await nameOf(tx, actorId)} moved it to In review.`,
    href: `/dashboard/tasks/${taskId}`,
  });
}

/** Quick status change (the buttons on the task lists). */
export async function setTaskStatus(
  db: Db,
  actor: Actor,
  orgId: string,
  taskId: string,
  status: unknown,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { task, own, project, can } = await loadTask(tx, actor, orgId, taskId);
    if (!can("project.task.update", own)) throw FORBIDDEN();
    const next = parseInput(z.enum(TASK_STATUSES, "Choose a valid status"), status);
    assertProjectOpen(project);
    if (next === task.status) return;
    await tx
      .update(tasks)
      .set({
        status: next,
        progress: next === "done" ? 100 : task.progress,
        completedAt: completedAtFor(next, null),
        updatedAt: new Date(),
      })
      .where(eq(tasks.id, taskId));
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "task.status_changed",
      entityType: "task",
      entityId: taskId,
      data: { from: task.status, to: next },
    });
    if (next === "in_review")
      await notifyReview(tx, orgId, actor.userId, task.reporterId, taskId, task.title);
    if (next === "done")
      await emitEvent(tx, orgId, "task.completed", {
        id: taskId,
        title: task.title,
        projectId: task.projectId,
      });
  });
}

export async function deleteTask(
  db: Db,
  actor: Actor,
  orgId: string,
  taskId: string,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { task, own, project, can } = await loadTask(tx, actor, orgId, taskId);
    if (!can("project.task.delete", own)) throw FORBIDDEN();
    assertProjectOpen(project);
    await tx.delete(tasks).where(eq(tasks.id, taskId));
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "task.deleted",
      entityType: "task",
      entityId: taskId,
      data: { number: task.number, title: task.title, projectId: task.projectId },
    });
  });
}

// ---------- comments ----------

const commentInput = z
  .string("Write a comment")
  .trim()
  .min(1, "Write a comment")
  .max(4000, "Comments can be 4,000 characters at most");

/** Anyone who can see a task may comment on it (as long as the project is open). */
export async function addTaskComment(
  db: Db,
  actor: Actor,
  orgId: string,
  taskId: string,
  body: unknown,
): Promise<{ id: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { project, task, assigneeIds } = await loadTask(tx, actor, orgId, taskId);
    assertProjectOpen(project);
    const text = parseInput(commentInput, body);
    const [c] = await tx
      .insert(taskComments)
      .values({ orgId, taskId, authorId: actor.userId, body: text })
      .returning({ id: taskComments.id });
    // the people on the task and whoever asked for it hear about the comment
    await notify(tx, orgId, actor.userId, [...assigneeIds, task.reporterId], {
      kind: "task_comment",
      title: `${await nameOf(tx, actor.userId)} commented on ${task.title}`,
      body: text,
      href: `/dashboard/tasks/${taskId}`,
    });
    return { id: c!.id };
  });
}

// ---------- read ----------

export type Person = { userId: string; name: string };

export type TaskRow = {
  id: string;
  number: number;
  title: string;
  status: string;
  priority: string;
  tag: string | null;
  progress: number;
  estimateMinutes: number | null;
  /** Time logged on the task so far, by everyone. */
  spentMinutes: number;
  dueDate: string | null;
  createdAt: Date;
  projectId: string;
  projectName: string;
  projectColor: string | null;
  reporter: Person | null;
  assignees: Person[];
  commentCount: number;
  /** Set on a sub-task: the task it belongs to. */
  parentTaskId: string | null;
  parentNumber: number | null;
  /** Sub-tasks of this task, and how many are done. */
  subtaskCount: number;
  subtaskDone: number;
  /** May the person asking change this task? (For showing controls; the server re-checks.) */
  canUpdate: boolean;
};

export type TaskDetail = TaskRow & {
  description: string | null;
  createdBy: Person | null;
  completedAt: Date | null;
  comments: { id: string; author: Person | null; body: string; createdAt: Date }[];
  canDelete: boolean;
  canAssign: boolean;
  /** People on the project. */
  projectPeople: Person[];
  /** Everyone else active in the business, when I may add people to the project (else empty). */
  otherPeople: Person[];
};

const personName = sql<string>`coalesce(nullif(trim(${users.fullName}), ''), ${users.email})`;

/** Turns the raw rows of a task list into TaskRows (names, assignees, permissions). */
async function decorate(
  tx: Tx,
  actor: Actor,
  rows: {
    id: string;
    number: number;
    title: string;
    status: string;
    priority: string;
    tag: string | null;
    progress: number;
    estimateMinutes: number | null;
    spentMinutes: number;
    dueDate: string | null;
    createdAt: Date;
    projectId: string;
    projectName: string;
    projectColor: string | null;
    projectStatus: string;
    createdBy: string;
    reporterId: string | null;
    commentCount: number;
    parentTaskId: string | null;
    parentNumber: number | null;
    subtaskCount: number;
    subtaskDone: number;
  }[],
  canUpdate: (row: { projectId: string; projectStatus: string }, own: boolean) => boolean,
): Promise<TaskRow[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const people = await tx
    .select({
      taskId: taskAssignees.taskId,
      userId: users.id,
      fullName: users.fullName,
      email: users.email,
    })
    .from(taskAssignees)
    .innerJoin(users, eq(users.id, taskAssignees.userId))
    .where(inArray(taskAssignees.taskId, ids))
    .orderBy(asc(taskAssignees.createdAt));
  const reporterIds = [...new Set(rows.map((r) => r.reporterId).filter((x): x is string => !!x))];
  const reporters = reporterIds.length
    ? await tx
        .select({ id: users.id, fullName: users.fullName, email: users.email })
        .from(users)
        .where(inArray(users.id, reporterIds))
    : [];
  const byTask = new Map<string, Person[]>();
  for (const p of people) {
    const list = byTask.get(p.taskId) ?? [];
    list.push({ userId: p.userId, name: displayName(p.fullName, p.email) });
    byTask.set(p.taskId, list);
  }
  const reporterById = new Map(
    reporters.map((r) => [r.id, { userId: r.id, name: displayName(r.fullName, r.email) }]),
  );
  return rows.map(({ projectStatus, createdBy, reporterId, ...r }) => {
    const assignees = byTask.get(r.id) ?? [];
    const own = isOwn(
      { createdBy, reporterId },
      assignees.map((a) => a.userId),
      actor,
    );
    return {
      ...r,
      reporter: reporterId ? (reporterById.get(reporterId) ?? null) : null,
      assignees,
      canUpdate:
        projectStatus !== "archived" && canUpdate({ projectId: r.projectId, projectStatus }, own),
    };
  });
}

const rowColumns = {
  id: tasks.id,
  number: tasks.number,
  title: tasks.title,
  status: tasks.status,
  priority: tasks.priority,
  tag: tasks.tag,
  progress: tasks.progress,
  estimateMinutes: tasks.estimateMinutes,
  spentMinutes: sql<number>`(select coalesce(sum(te.minutes), 0)::int from ${timeEntries} te where te.task_id = ${tasks.id})`,
  dueDate: tasks.dueDate,
  createdAt: tasks.createdAt,
  projectId: projects.id,
  projectName: projects.name,
  projectColor: projects.color,
  projectStatus: projects.status,
  createdBy: tasks.createdBy,
  reporterId: tasks.reporterId,
  commentCount: sql<number>`(select count(*)::int from ${taskComments} c where c.task_id = ${tasks.id})`,
  parentTaskId: tasks.parentTaskId,
  parentNumber: sql<
    number | null
  >`(select pt.number from tasks pt where pt.id = "tasks"."parent_task_id")`,
  subtaskCount: sql<number>`(select count(*)::int from tasks st where st.parent_task_id = "tasks"."id")`,
  subtaskDone: sql<number>`(select count(*)::int from tasks st where st.parent_task_id = "tasks"."id" and st.status = 'done')`,
};

const PRIORITY_ORDER = sql`case ${tasks.priority} when 'urgent' then 0 when 'high' then 1 when 'medium' then 2 else 3 end`;

export type ProjectTasks = {
  tasks: TaskRow[];
  can: { read: boolean; create: boolean; assign: boolean };
};

/** Tasks of one project. If the person can see the project but not its tasks, `can.read` is false. */
export async function listProjectTasks(
  db: Db,
  actor: Actor,
  orgId: string,
  projectId: string,
): Promise<ProjectTasks> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { project, can } = await authorizeProject(
      tx,
      actor,
      orgId,
      projectId,
      "project.project.read",
    );
    if (!can("project.task.read"))
      return { tasks: [], can: { read: false, create: false, assign: false } };
    const rows = await tx
      .select(rowColumns)
      .from(tasks)
      .innerJoin(projects, eq(projects.id, tasks.projectId))
      .where(and(eq(tasks.orgId, orgId), eq(tasks.projectId, projectId)))
      .orderBy(sql`${tasks.status} = 'done'`, PRIORITY_ORDER, sql`${tasks.dueDate} asc nulls last`);
    const open = project.status !== "archived";
    return {
      tasks: await decorate(tx, actor, rows, (_r, own) => can("project.task.update", own)),
      can: {
        read: true,
        create: open && can("project.task.create"),
        assign: can("project.task.assign"),
      },
    };
  });
}

export type TaskFilter = "mine" | "open" | "done";

/**
 * Tasks across every project the person can see: "mine" (open tasks I'm on), "open" (all open)
 * or "done". People with project-only access see the projects they are on.
 */
export async function listTasks(
  db: Db,
  actor: Actor,
  orgId: string,
  filter: TaskFilter,
): Promise<TaskRow[]> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const projectScope = await authorize(tx, actor, orgId, "project.project.read");
    const taskScope = await authorize(tx, actor, orgId, "project.task.read");
    const updateScope = await authorize(tx, actor, orgId, "project.task.update").catch(() => null);
    const filters = [eq(tasks.orgId, orgId), ne(projects.status, "archived")];
    if (projectScope !== "ALL" || taskScope !== "ALL") {
      filters.push(
        sql`exists (select 1 from ${projectMembers} pm where pm.project_id = ${tasks.projectId} and pm.user_id = ${actor.userId})`,
      );
    }
    if (filter === "done") filters.push(eq(tasks.status, "done"));
    else filters.push(ne(tasks.status, "done"));
    if (filter === "mine") {
      filters.push(
        sql`exists (select 1 from ${taskAssignees} ta where ta.task_id = ${tasks.id} and ta.user_id = ${actor.userId})`,
      );
    }
    const rows = await tx
      .select(rowColumns)
      .from(tasks)
      .innerJoin(projects, eq(projects.id, tasks.projectId))
      .where(and(...filters))
      .orderBy(
        ...(filter === "done"
          ? [desc(tasks.completedAt)]
          : [sql`${tasks.dueDate} asc nulls last`, PRIORITY_ORDER]),
        desc(tasks.number),
      )
      .limit(500);
    const memberOf = new Set(
      (
        await tx
          .select({ projectId: projectMembers.projectId })
          .from(projectMembers)
          .where(and(eq(projectMembers.orgId, orgId), eq(projectMembers.userId, actor.userId)))
      ).map((r) => r.projectId),
    );
    const canUpdate = (r: { projectId: string }, own: boolean) =>
      Boolean(updateScope) &&
      scopeCovers(updateScope!, { isProjectMember: memberOf.has(r.projectId), isOwnRecord: own });
    return decorate(tx, actor, rows, canUpdate);
  });
}

/** One task with its description, comments and who can be put on it. */
export async function getTask(
  db: Db,
  actor: Actor,
  orgId: string,
  taskId: string,
): Promise<TaskDetail> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { task, own, can } = await loadTask(tx, actor, orgId, taskId);
    const [row] = await tx
      .select(rowColumns)
      .from(tasks)
      .innerJoin(projects, eq(projects.id, tasks.projectId))
      .where(eq(tasks.id, taskId));
    const [decorated] = await decorate(tx, actor, [row!], () => can("project.task.update", own));
    const comments = await tx
      .select({
        id: taskComments.id,
        body: taskComments.body,
        createdAt: taskComments.createdAt,
        authorId: users.id,
        fullName: users.fullName,
        email: users.email,
      })
      .from(taskComments)
      .leftJoin(users, eq(users.id, taskComments.authorId))
      .where(eq(taskComments.taskId, taskId))
      .orderBy(asc(taskComments.createdAt));
    const people = await tx
      .select({ userId: users.id, fullName: users.fullName, email: users.email })
      .from(projectMembers)
      .innerJoin(users, eq(users.id, projectMembers.userId))
      .where(eq(projectMembers.projectId, task.projectId))
      .orderBy(asc(personName));
    const [creator] = await tx
      .select({ userId: users.id, fullName: users.fullName, email: users.email })
      .from(users)
      .where(eq(users.id, task.createdBy));
    const open = row!.projectStatus !== "archived";
    const otherPeople = can("project.member.manage")
      ? (await activeTeam(tx, orgId)).filter((p) => !people.some((x) => x.userId === p.userId))
      : [];
    return {
      ...decorated!,
      otherPeople,
      description: task.description,
      completedAt: task.completedAt,
      createdBy: creator
        ? { userId: creator.userId, name: displayName(creator.fullName, creator.email) }
        : null,
      comments: comments.map((c) => ({
        id: c.id,
        body: c.body,
        createdAt: c.createdAt,
        author: c.authorId
          ? { userId: c.authorId, name: displayName(c.fullName, c.email ?? "") }
          : null,
      })),
      canDelete: open && can("project.task.delete", own),
      canAssign: can("project.task.assign"),
      projectPeople: people.map((p) => ({
        userId: p.userId,
        name: displayName(p.fullName, p.email),
      })),
    };
  });
}

export type TaskProjectOption = {
  id: string;
  name: string;
  /** People on the project. */
  people: Person[];
  /** Everyone else active in the business, when I may add people to this project (else empty). */
  otherPeople: Person[];
  canAssign: boolean;
};

/** Everyone active in the business, by name. */
async function activeTeam(tx: Tx, orgId: string): Promise<Person[]> {
  const rows = await tx
    .select({ userId: users.id, fullName: users.fullName, email: users.email })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.orgId, orgId), eq(memberships.status, "active")))
    .orderBy(asc(personName));
  return rows.map((r) => ({ userId: r.userId, name: displayName(r.fullName, r.email) }));
}

/** Projects I may add tasks to, with the people who can be put on tasks there (the new-task form). */
export async function listTaskProjects(
  db: Db,
  actor: Actor,
  orgId: string,
): Promise<TaskProjectOption[]> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const createScope = await authorize(tx, actor, orgId, "project.task.create").catch(() => null);
    if (!createScope) return [];
    const assignScope = await authorize(tx, actor, orgId, "project.task.assign").catch(() => null);
    const manageScope = await authorize(tx, actor, orgId, "project.member.manage").catch(
      () => null,
    );
    const team = manageScope ? await activeTeam(tx, orgId) : [];
    const open = await tx
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(and(eq(projects.orgId, orgId), ne(projects.status, "archived")))
      .orderBy(asc(projects.name));
    const members = await tx
      .select({
        projectId: projectMembers.projectId,
        userId: users.id,
        fullName: users.fullName,
        email: users.email,
      })
      .from(projectMembers)
      .innerJoin(users, eq(users.id, projectMembers.userId))
      .where(eq(projectMembers.orgId, orgId))
      .orderBy(asc(personName));
    const onIt = (pid: string) =>
      members.some((m) => m.projectId === pid && m.userId === actor.userId);
    return open
      .filter((p) => createScope === "ALL" || onIt(p.id))
      .map((p) => {
        const people = members
          .filter((m) => m.projectId === p.id)
          .map((m) => ({ userId: m.userId, name: displayName(m.fullName, m.email) }));
        const canManage = manageScope === "ALL" || (manageScope === "PROJ" && onIt(p.id));
        return {
          ...p,
          canAssign: assignScope === "ALL" || (assignScope === "PROJ" && onIt(p.id)),
          people,
          otherPeople: canManage
            ? team.filter((t) => !people.some((x) => x.userId === t.userId))
            : [],
        };
      });
  });
}

export type MyTask = {
  id: string;
  number: number;
  title: string;
  status: string;
  dueDate: string | null;
  projectId: string;
  projectName: string;
};

/** Open tasks I'm on, soonest due date first. */
export async function listMyTasks(db: Db, actor: Actor, orgId: string): Promise<MyTask[]> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "project.task.read");
    return tx
      .select({
        id: tasks.id,
        number: tasks.number,
        title: tasks.title,
        status: tasks.status,
        dueDate: tasks.dueDate,
        projectId: projects.id,
        projectName: projects.name,
        projectColor: projects.color,
      })
      .from(tasks)
      .innerJoin(projects, eq(projects.id, tasks.projectId))
      .innerJoin(
        taskAssignees,
        and(eq(taskAssignees.taskId, tasks.id), eq(taskAssignees.userId, actor.userId)),
      )
      .where(and(eq(tasks.orgId, orgId), ne(tasks.status, "done"), ne(projects.status, "archived")))
      .orderBy(sql`${tasks.dueDate} asc nulls last`, asc(tasks.createdAt));
  });
}
