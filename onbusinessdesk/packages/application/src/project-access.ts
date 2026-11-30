import { projectMembers, projects, type Tx } from "@obd/db";
import { resolveScope, scopeCovers, type PermissionKey } from "@obd/domain";
import { and, eq } from "drizzle-orm";
import { AUTHZ_OPTIONS, loadMember } from "./authorization";
import { AppError } from "./errors";
import { isUuid } from "./input";
import type { Actor } from "./organizations";

/** Shared by projects and tasks. Not exported from the package: the web app goes through use cases. */

export async function isProjectMember(tx: Tx, orgId: string, projectId: string, userId: string) {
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
export async function authorizeProject(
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
  /** `isOwnRecord` matters only for OWN-scoped permissions (e.g. a Member updating their own task). */
  const can = (p: PermissionKey, isOwnRecord = false) => {
    const scope = resolveScope(member.roleKey, p, member.grants, AUTHZ_OPTIONS);
    return Boolean(scope) && scopeCovers(scope!, { isProjectMember: onProject, isOwnRecord });
  };

  if (!project || !can("project.project.read"))
    throw new AppError("NOT_FOUND", "Project not found.");
  if (!can(permission)) throw new AppError("FORBIDDEN", "You don't have permission to do that.");
  return { project, can, onProject };
}
