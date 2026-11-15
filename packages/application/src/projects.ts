import {
  auditEvents,
  contacts,
  memberships,
  projectMembers,
  projects,
  users,
  withTenant,
  type Db,
  type Tx,
} from "@obd/db";
import { resolveScope, scopeCovers, type PermissionKey } from "@obd/domain";
import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import { authorize, AUTHZ_OPTIONS, loadMember } from "./authorization";
import { AppError } from "./errors";
import { isUuid, optionalDate, optionalText, optionalUuid, parseInput } from "./input";
import type { Actor } from "./organizations";

// ---------- input ----------

const projectFields = {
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

// ---------- access ----------

async function isProjectMember(tx: Tx, orgId: string, projectId: string, userId: string) {
  const [row] = await tx
    .select({ id: projectMembers.id })
    .from(projectMembers)
    .where(
      and(
        eq(projectMembers.orgId, orgId),
        eq(projectMembers.projectId, projectId),
        eq(projectMembers.userId, userId),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/**
 * The gate for anything that touches ONE project. It answers two questions:
 *  1. May this person see this project at all?  If not → "not found" (we don't reveal that it exists).
 *  2. May they do `permission` on it?           If not → "forbidden".
 * PROJ-scoped permissions pass only when the person is on the project.
 */
async function authorizeProject(
  tx: Tx,
  actor: Actor,
  orgId: string,
  projectId: string,
  permission: PermissionKey,
) {
  const member = await loadMember(tx, actor, orgId);
  if (!member) throw new AppError("FORBIDDEN", "You don't have permission to do that.");

  const [project] = isUuid(projectId)
    ? await tx
        .select()
        .from(projects)
        .where(and(eq(projects.id, projectId), eq(projects.orgId, orgId)))
        .limit(1)
    : [];
  const onProject = project ? await isProjectMember(tx, orgId, projectId, actor.userId) : false;
  const can = (p: PermissionKey) => {
    const scope = resolveScope(member.roleKey, p, member.grants, AUTHZ_OPTIONS);
    return Boolean(scope) && scopeCovers(scope!, { isProjectMember: onProject });
  };

  if (!project || !can("project.project.read"))
    throw new AppError("NOT_FOUND", "Project not found.");
  if (!can(permission)) throw new AppError("FORBIDDEN", "You don't have permission to do that.");
  return { project, can };
}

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
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "project.project.create");
    const data = parseInput(createProjectInput, input);
    await assertContactInOrg(tx, orgId, data.clientId);

    const [project] = await tx
      .insert(projects)
      .values({ orgId, ...data, createdBy: actor.userId })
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
  });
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
    await tx
      .update(projects)
      .set({ ...data, updatedAt: new Date() })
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

// ---------- read ----------

export type ProjectSummary = {
  id: string;
  name: string;
  status: string;
  dueDate: string | null;
  clientName: string | null;
};

/** ALL scope: every project. PROJ scope (Members, Viewers): only projects they are on. */
export async function listProjects(
  db: Db,
  actor: Actor,
  orgId: string,
  opts: { includeArchived?: boolean } = {},
): Promise<ProjectSummary[]> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const scope = await authorize(tx, actor, orgId, "project.project.read");
    const filters = [eq(projects.orgId, orgId)];
    if (!opts.includeArchived) filters.push(ne(projects.status, "archived"));
    if (scope !== "ALL") {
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
    return tx
      .select({
        id: projects.id,
        name: projects.name,
        status: projects.status,
        dueDate: projects.dueDate,
        clientName: contacts.name,
      })
      .from(projects)
      .leftJoin(contacts, eq(contacts.id, projects.clientId))
      .where(and(...filters))
      .orderBy(desc(projects.createdAt));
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
  members: { userId: string; email: string; fullName: string | null }[];
  /** What the person asking may do on THIS project (for showing buttons; the server re-checks). */
  can: { update: boolean; archive: boolean; manageMembers: boolean };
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
      members,
      can: {
        update: can("project.project.update"),
        archive: can("project.project.archive"),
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
