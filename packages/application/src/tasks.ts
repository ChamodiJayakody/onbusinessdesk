import { auditEvents, projects, tasks, users, withTenant, type Db, type Tx } from "@obd/db";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { authorize } from "./authorization";
import { AppError } from "./errors";
import { isUuid, optionalDate, optionalText, optionalUuid, parseInput } from "./input";
import type { Actor } from "./organizations";
import { authorizeProject, isProjectMember } from "./project-access";

// ---------- input ----------

const TASK_STATUSES = ["todo", "in_progress", "done"] as const;
const taskFields = {
  title: z.string().trim().min(2, "Task title is too short").max(200, "Task title is too long"),
  description: optionalText(4000),
  dueDate: optionalDate,
  assigneeId: optionalUuid,
};
export const createTaskInput = z.object(taskFields);
export const updateTaskInput = z.object({ ...taskFields, status: z.enum(TASK_STATUSES) });

// ---------- rules ----------

const FORBIDDEN = () => new AppError("FORBIDDEN", "You don't have permission to do that.");
const NOT_FOUND = () => new AppError("NOT_FOUND", "Task not found.");

/** "Own" task = assigned to you, or created by you (the OWN scope in the permission sheet). */
const isOwn = (task: { assigneeId: string | null; createdBy: string }, actor: Actor) =>
  task.assigneeId === actor.userId || task.createdBy === actor.userId;

/**
 * Who may be put on a task. People with `project.task.assign` can pick anyone on the project.
 * Everyone else may only take a task themselves, hand their own task back, or leave it as it is.
 */
function assertAssigneeChangeAllowed(
  canAssign: boolean,
  actor: Actor,
  current: string | null,
  next: string | null,
) {
  if (canAssign || next === current || next === actor.userId) return;
  if (next === null && current === actor.userId) return;
  throw new AppError("FORBIDDEN", "You can only assign tasks to yourself.");
}

/** The assignee must be on the project, otherwise they couldn't even see the task. */
async function assertAssigneeOnProject(
  tx: Tx,
  orgId: string,
  projectId: string,
  userId: string | null,
) {
  if (userId && !(await isProjectMember(tx, orgId, projectId, userId))) {
    throw new AppError(
      "VALIDATION",
      "Add that person to the project before assigning them a task.",
    );
  }
}

function assertProjectOpen(project: { status: string }) {
  if (project.status === "archived") {
    throw new AppError(
      "CONFLICT",
      "This project is archived. Restore it before changing its tasks.",
    );
  }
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
  return { task, ...gate };
}

// ---------- create / update / delete ----------

export async function createTask(
  db: Db,
  actor: Actor,
  orgId: string,
  projectId: string,
  input: unknown,
): Promise<{ id: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { project, can } = await authorizeProject(
      tx,
      actor,
      orgId,
      projectId,
      "project.task.create",
    );
    const data = parseInput(createTaskInput, input);
    assertProjectOpen(project);
    assertAssigneeChangeAllowed(can("project.task.assign"), actor, null, data.assigneeId);
    await assertAssigneeOnProject(tx, orgId, projectId, data.assigneeId);

    const [task] = await tx
      .insert(tasks)
      .values({ orgId, projectId, ...data, createdBy: actor.userId })
      .returning({ id: tasks.id });
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "task.created",
      entityType: "task",
      entityId: task!.id,
      data: { title: data.title, projectId, assigneeId: data.assigneeId },
    });
    return { id: task!.id };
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
    const { task, project, can } = await loadTask(tx, actor, orgId, taskId);
    if (!can("project.task.update", isOwn(task, actor))) throw FORBIDDEN();
    const data = parseInput(updateTaskInput, input);
    assertProjectOpen(project);
    assertAssigneeChangeAllowed(
      can("project.task.assign"),
      actor,
      task.assigneeId,
      data.assigneeId,
    );
    if (data.assigneeId !== task.assigneeId) {
      await assertAssigneeOnProject(tx, orgId, task.projectId, data.assigneeId);
    }

    const completedAt = data.status === "done" ? (task.completedAt ?? new Date()) : null;
    await tx
      .update(tasks)
      .set({ ...data, completedAt, updatedAt: new Date() })
      .where(eq(tasks.id, taskId));
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "task.updated",
      entityType: "task",
      entityId: taskId,
      data: {
        status: { from: task.status, to: data.status },
        assigneeId: { from: task.assigneeId, to: data.assigneeId },
      },
    });
  });
}

/** Quick status change (the buttons on My Work and the task list). */
export async function setTaskStatus(
  db: Db,
  actor: Actor,
  orgId: string,
  taskId: string,
  status: unknown,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { task, project, can } = await loadTask(tx, actor, orgId, taskId);
    if (!can("project.task.update", isOwn(task, actor))) throw FORBIDDEN();
    const next = parseInput(z.enum(TASK_STATUSES, "Choose a valid status"), status);
    assertProjectOpen(project);
    if (next === task.status) return;
    await tx
      .update(tasks)
      .set({
        status: next,
        completedAt: next === "done" ? new Date() : null,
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
  });
}

export async function deleteTask(
  db: Db,
  actor: Actor,
  orgId: string,
  taskId: string,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { task, project, can } = await loadTask(tx, actor, orgId, taskId);
    if (!can("project.task.delete", isOwn(task, actor))) throw FORBIDDEN();
    assertProjectOpen(project);
    await tx.delete(tasks).where(eq(tasks.id, taskId));
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "task.deleted",
      entityType: "task",
      entityId: taskId,
      data: { title: task.title, projectId: task.projectId },
    });
  });
}

// ---------- read ----------

export type TaskRow = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  dueDate: string | null;
  assigneeId: string | null;
  assigneeName: string | null;
  /** May the person asking change this task? (For showing controls; the server re-checks.) */
  canUpdate: boolean;
  canDelete: boolean;
};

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
    const open = project.status !== "archived";
    const rows = await tx
      .select({
        id: tasks.id,
        title: tasks.title,
        description: tasks.description,
        status: tasks.status,
        dueDate: tasks.dueDate,
        assigneeId: tasks.assigneeId,
        createdBy: tasks.createdBy,
        assigneeName: sql<string | null>`coalesce(${users.fullName}, ${users.email})`,
      })
      .from(tasks)
      .leftJoin(users, eq(users.id, tasks.assigneeId))
      .where(and(eq(tasks.orgId, orgId), eq(tasks.projectId, projectId)))
      .orderBy(
        sql`${tasks.status} = 'done'`,
        sql`${tasks.dueDate} asc nulls last`,
        asc(tasks.createdAt),
      );
    return {
      tasks: rows.map(({ createdBy, ...t }) => {
        const own = isOwn({ assigneeId: t.assigneeId, createdBy }, actor);
        return {
          ...t,
          canUpdate: open && can("project.task.update", own),
          canDelete: open && can("project.task.delete", own),
        };
      }),
      can: {
        read: true,
        create: open && can("project.task.create"),
        assign: can("project.task.assign"),
      },
    };
  });
}

export type MyTask = {
  id: string;
  title: string;
  status: string;
  dueDate: string | null;
  projectId: string;
  projectName: string;
};

/** My Work: open tasks assigned to me, soonest due date first (Blueprint: "My Work"). */
export async function listMyTasks(db: Db, actor: Actor, orgId: string): Promise<MyTask[]> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "project.task.read");
    return tx
      .select({
        id: tasks.id,
        title: tasks.title,
        status: tasks.status,
        dueDate: tasks.dueDate,
        projectId: projects.id,
        projectName: projects.name,
      })
      .from(tasks)
      .innerJoin(projects, eq(projects.id, tasks.projectId))
      .where(
        and(
          eq(tasks.orgId, orgId),
          eq(tasks.assigneeId, actor.userId),
          ne(tasks.status, "done"),
          ne(projects.status, "archived"),
        ),
      )
      .orderBy(sql`${tasks.dueDate} asc nulls last`, asc(tasks.createdAt));
  });
}
