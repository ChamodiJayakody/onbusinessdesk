import {
  auditEvents,
  contacts,
  files,
  financeEntries,
  invoices,
  memberships,
  projectMembers,
  projects,
  quotes,
  taskAssignees,
  tasks,
  users,
  withTenant,
  type Db,
  type Tx,
} from "@obd/db";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { isProjectColor, nextProjectColor } from "@obd/domain";
import { z } from "zod";
import { authorize } from "./authorization";
import { covers, myProjectIds, scopeOf } from "./invoices";
import { AppError } from "./errors";
import { isUuid, optionalDate, optionalText, optionalUuid, parseInput } from "./input";
import type { Actor } from "./organizations";
import type { FileStore } from "./file-store";
import { authorizeProject } from "./project-access";

// ---------- input ----------

const colorField = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? undefined : v),
  z.string().refine(isProjectColor, "Choose one of the colours").optional(),
);

const projectFields = {
  color: colorField,
  name: z.string().trim().min(2, "Project name is too short").max(120, "Project name is too long"),
  description: optionalText(2000),
  clientId: optionalUuid,
  startDate: optionalDate,
  dueDate: optionalDate,
};
const datesInOrder = (d: { startDate: string | null; dueDate: string | null }) =>
  !d.startDate || !d.dueDate || d.dueDate >= d.startDate;
const datesMessage = { message: "The due date can't be before the start date", path: ["dueDate"] };

export const createProjectInput = z.object(projectFields).refine(datesInOrder, datesMessage);
export const updateProjectInput = z
  .object({ ...projectFields, status: z.enum(["active", "on_hold", "completed"]) })
  .refine(datesInOrder, datesMessage);

// ---------- helpers ----------

/** Foreign keys don't respect tenant rules, so check the client really belongs to this business. */
async function assertContactInOrg(tx: Tx, orgId: string, contactId: string | null) {
  if (!contactId) return;
  const [c] = await tx
    .select({ id: contacts.id })
    .from(contacts)
    .where(and(eq(contacts.id, contactId), eq(contacts.orgId, orgId)))
    .limit(1);
  if (!c) throw new AppError("VALIDATION", "Choose a client from your list.");
}

// ---------- create / update / archive ----------

export async function createProject(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
): Promise<{ id: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, (tx) =>
    insertProject(tx, actor, orgId, input),
  );
}

/** createProject inside a transaction that's already open (the sales pipeline uses it). */
export async function insertProject(
  tx: Tx,
  actor: Actor,
  orgId: string,
  input: unknown,
): Promise<{ id: string }> {
  {
    await authorize(tx, actor, orgId, "project.project.create");
    const data = parseInput(createProjectInput, input);
    await assertContactInOrg(tx, orgId, data.clientId);
    // no colour chosen: the palette colour used least so far in this business
    const color =
      data.color ??
      nextProjectColor(
        (
          await tx
            .select({ color: projects.color })
            .from(projects)
            .where(and(eq(projects.orgId, orgId), ne(projects.status, "archived")))
        ).map((r) => r.color),
      );

    const [project] = await tx
      .insert(projects)
      .values({ orgId, ...data, color, createdBy: actor.userId })
      .returning({ id: projects.id });
    // The creator joins the project, so PROJ-scoped permissions cover it straight away.
    await tx.insert(projectMembers).values({ orgId, projectId: project!.id, userId: actor.userId });
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "project.created",
      entityType: "project",
      entityId: project!.id,
      data: { name: data.name },
    });
    return { id: project!.id };
  }
}

export async function updateProject(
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
      "project.project.update",
    );
    const data = parseInput(updateProjectInput, input);
    if (project.status === "archived") {
      throw new AppError("CONFLICT", "This project is archived. Restore it before making changes.");
    }
    await assertContactInOrg(tx, orgId, data.clientId);
    const { color, ...rest } = data;
    await tx
      .update(projects)
      .set({ ...rest, ...(color ? { color } : {}), updatedAt: new Date() })
      .where(eq(projects.id, projectId));
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "project.updated",
      entityType: "project",
      entityId: projectId,
      data: { name: data.name, status: data.status },
    });
  });
}

export async function setProjectArchived(
  db: Db,
  actor: Actor,
  orgId: string,
  projectId: string,
  archived: boolean,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { project } = await authorizeProject(
      tx,
      actor,
      orgId,
      projectId,
      "project.project.archive",
    );
    const status = archived ? "archived" : "active";
    if ((project.status === "archived") === archived) return;
    await tx
      .update(projects)
      .set({ status, updatedAt: new Date() })
      .where(eq(projects.id, projectId));
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: archived ? "project.archived" : "project.restored",
      entityType: "project",
      entityId: projectId,
      data: { name: project.name },
    });
  });
}

/**
 * Deletes a project for good: its tasks, time, chat and files go with it. The person must type
 * the project's name to confirm. Projects with money records (invoices, quotes, income or
 * expenses) can't be deleted, because the books must keep them; archive those instead.
 */
export async function deleteProject(
  db: Db,
  store: FileStore | null,
  actor: Actor,
  orgId: string,
  projectId: string,
  typedName: unknown,
): Promise<void> {
  const keys = await withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { project } = await authorizeProject(
      tx,
      actor,
      orgId,
      projectId,
      "project.project.delete",
    );
    if (typeof typedName !== "string" || typedName.trim() !== project.name.trim())
      throw new AppError("VALIDATION", "Type the project's name exactly to delete it.");

    const [money] = await tx
      .select({
        n: sql<number>`(select count(*) from ${invoices} where ${invoices.projectId} = ${projectId})
          + (select count(*) from ${quotes} where ${quotes.projectId} = ${projectId})
          + (select count(*) from ${financeEntries} where ${financeEntries.projectId} = ${projectId})`.mapWith(
          Number,
        ),
      })
      .from(projects)
      .where(eq(projects.id, projectId));
    if ((money?.n ?? 0) > 0)
      throw new AppError(
        "CONFLICT",
        "This project has invoices, quotes or money records, so it can't be deleted. Archive it instead.",
      );

    const gone = await tx
      .delete(files)
      .where(
        and(eq(files.orgId, orgId), eq(files.ownerType, "project"), eq(files.ownerId, projectId)),
      )
      .returning({ key: files.storageKey });
    await tx.delete(projects).where(eq(projects.id, projectId));
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "project.deleted",
      entityType: "project",
      entityId: projectId,
      data: { name: project.name, files: gone.length },
    });
    return gone.map((g) => g.key);
  });
  // the records are gone (committed); now remove the bytes. A failure only leaves an
  // unreachable orphan in storage.
  if (store) await Promise.all(keys.map((k) => store.delete(k).catch(() => undefined)));
}

// ---------- read ----------

export type ProjectSummary = {
  id: string;
  name: string;
  status: string;
  startDate: string | null;
  dueDate: string | null;
  color: string | null;
  clientId: string | null;
  clientName: string | null;
  taskCount: number;
  doneCount: number;
  memberCount: number;
  /** May the person asking change this project from the list? (The server re-checks.) */
  canUpdate: boolean;
};

/** ALL scope: every project. PROJ scope (Members, Viewers): only projects they are on. */
export async function listProjects(
  db: Db,
  actor: Actor,
  orgId: string,
  opts: { includeArchived?: boolean; onlyMine?: boolean } = {},
): Promise<ProjectSummary[]> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const scope = await authorize(tx, actor, orgId, "project.project.read");
    const filters = [eq(projects.orgId, orgId)];
    if (!opts.includeArchived) filters.push(ne(projects.status, "archived"));
    if (scope !== "ALL" || opts.onlyMine) {
      const mine = await tx
        .select({ projectId: projectMembers.projectId })
        .from(projectMembers)
        .where(and(eq(projectMembers.orgId, orgId), eq(projectMembers.userId, actor.userId)));
      if (mine.length === 0) return [];
      filters.push(
        inArray(
          projects.id,
          mine.map((m) => m.projectId),
        ),
      );
    }
    const updateScope = await scopeOf(tx, actor, orgId, "project.project.update");
    const mineIds =
      updateScope && updateScope !== "ALL" ? await myProjectIds(tx, orgId, actor.userId) : [];
    const rows = await tx
      .select({
        id: projects.id,
        name: projects.name,
        status: projects.status,
        startDate: projects.startDate,
        dueDate: projects.dueDate,
        color: projects.color,
        clientId: projects.clientId,
        clientName: contacts.name,
        taskCount: sql<number>`(select count(*)::int from ${tasks} t where t.project_id = ${projects.id})`,
        doneCount: sql<number>`(select count(*)::int from ${tasks} t where t.project_id = ${projects.id} and t.status = 'done')`,
        memberCount: sql<number>`(select count(*)::int from ${projectMembers} pm where pm.project_id = ${projects.id})`,
      })
      .from(projects)
      .leftJoin(contacts, eq(contacts.id, projects.clientId))
      .where(and(...filters))
      .orderBy(desc(projects.createdAt));
    return rows.map((r) => ({
      ...r,
      canUpdate: r.status !== "archived" && covers(updateScope, r.id, mineIds),
    }));
  });
}

const rowPatch = z
  .object({
    color: colorField,
    name: projectFields.name.optional(),
    status: z.enum(["active", "on_hold", "completed"]).optional(),
    startDate: optionalDate.optional(),
    dueDate: optionalDate.optional(),
  })
  .strip();

/**
 * A change made right in the projects table: any of name, status, start and due date. The rest
 * of the project stays as it is.
 */
export async function updateProjectRow(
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
      "project.project.update",
    );
    if (project.status === "archived")
      throw new AppError("CONFLICT", "This project is archived. Restore it before making changes.");
    const patch = parseInput(rowPatch, input);
    const next = {
      name: patch.name ?? project.name,
      status: patch.status ?? project.status,
      startDate: patch.startDate !== undefined ? patch.startDate : project.startDate,
      dueDate: patch.dueDate !== undefined ? patch.dueDate : project.dueDate,
    };
    if (!datesInOrder(next)) throw new AppError("VALIDATION", datesMessage.message);
    await tx
      .update(projects)
      .set({ ...next, ...(patch.color ? { color: patch.color } : {}), updatedAt: new Date() })
      .where(eq(projects.id, projectId));
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "project.updated",
      entityType: "project",
      entityId: projectId,
      data: { name: next.name, status: next.status, from: "list" },
    });
  });
}

export type ProjectDetail = {
  id: string;
  name: string;
  description: string | null;
  status: string;
  startDate: string | null;
  dueDate: string | null;
  clientId: string | null;
  clientName: string | null;
  color: string | null;
  members: { userId: string; email: string; fullName: string | null }[];
  /** What the person asking may do on THIS project (for showing buttons; the server re-checks). */
  can: { update: boolean; archive: boolean; delete: boolean; manageMembers: boolean };
};

export async function getProject(
  db: Db,
  actor: Actor,
  orgId: string,
  projectId: string,
): Promise<ProjectDetail> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { project, can } = await authorizeProject(
      tx,
      actor,
      orgId,
      projectId,
      "project.project.read",
    );
    const [client] = project.clientId
      ? await tx
          .select({ name: contacts.name })
          .from(contacts)
          .where(eq(contacts.id, project.clientId))
      : [];
    const members = await tx
      .select({ userId: users.id, email: users.email, fullName: users.fullName })
      .from(projectMembers)
      .innerJoin(users, eq(users.id, projectMembers.userId))
      .where(and(eq(projectMembers.orgId, orgId), eq(projectMembers.projectId, projectId)))
      .orderBy(asc(projectMembers.createdAt));
    return {
      id: project.id,
      name: project.name,
      description: project.description,
      status: project.status,
      startDate: project.startDate,
      dueDate: project.dueDate,
      clientId: project.clientId,
      clientName: client?.name ?? null,
      color: project.color,
      members,
      can: {
        update: can("project.project.update"),
        archive: can("project.project.archive"),
        delete: can("project.project.delete"),
        manageMembers: can("project.member.manage"),
      },
    };
  });
}

// ---------- project members ----------

export async function addProjectMember(
  db: Db,
  actor: Actor,
  orgId: string,
  projectId: string,
  userId: string,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorizeProject(tx, actor, orgId, projectId, "project.member.manage");
    const [person] = isUuid(userId)
      ? await tx
          .select({ id: memberships.id })
          .from(memberships)
          .where(
            and(
              eq(memberships.orgId, orgId),
              eq(memberships.userId, userId),
              eq(memberships.status, "active"),
            ),
          )
          .limit(1)
      : [];
    if (!person) throw new AppError("VALIDATION", "Choose an active member of this business.");
    const added = await tx
      .insert(projectMembers)
      .values({ orgId, projectId, userId })
      .onConflictDoNothing()
      .returning({ id: projectMembers.id });
    if (added.length === 0) return; // already on the project
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "project.member_added",
      entityType: "project",
      entityId: projectId,
      data: { userId },
    });
  });
}

export async function removeProjectMember(
  db: Db,
  actor: Actor,
  orgId: string,
  projectId: string,
  userId: string,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorizeProject(tx, actor, orgId, projectId, "project.member.manage");
    const removed = isUuid(userId)
      ? await tx
          .delete(projectMembers)
          .where(
            and(
              eq(projectMembers.orgId, orgId),
              eq(projectMembers.projectId, projectId),
              eq(projectMembers.userId, userId),
            ),
          )
          .returning({ id: projectMembers.id })
      : [];
    if (removed.length === 0) return;
    // They can no longer see this project, so hand back their unfinished tasks.
    await tx.delete(taskAssignees).where(
      and(
        eq(taskAssignees.userId, userId),
        inArray(
          taskAssignees.taskId,
          tx
            .select({ id: tasks.id })
            .from(tasks)
            .where(and(eq(tasks.projectId, projectId), ne(tasks.status, "done"))),
        ),
      ),
    );
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "project.member_removed",
      entityType: "project",
      entityId: projectId,
      data: { userId },
    });
  });
}
