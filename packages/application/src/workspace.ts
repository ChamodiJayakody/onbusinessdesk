import {
  customRoles,
  memberPermissionGrants,
  memberships,
  organizations,
  setTenantOrg,
  users,
  withTenant,
  type Db,
} from "@obd/db";
import {
  cleanCustomPermissions,
  effectivePermissionsIn,
  isPermissionKey,
  isRoleKey,
  normalizeDepartments,
  ROLE_PERMISSIONS,
  type DepartmentKey,
} from "@obd/domain";
import { and, asc, eq, sql } from "drizzle-orm";
import { AUTHZ_OPTIONS, type Access } from "./authorization";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
import type { Actor } from "./organizations";
import { unreadChatCount } from "./chat";
import { activeDepartmentKeys, departmentNames } from "./departments";
import { isOffering, type Offering } from "@obd/domain";
import { loadRunningTimer, type RunningTimer } from "./time";

/** A business as the app frame needs it: no logo bytes, only a version for the logo's URL. */
export type WorkspaceOrg = {
  id: string;
  name: string;
  roleKey: string;
  /** The business's own role I have there, if any. */
  roleName: string | null;
  /** The plan the business is on (starter, growth, business). */
  planKey: string;
  primaryColor: string | null;
  secondaryColor: string | null;
  departments: DepartmentKey[];
  /** What the business sells: services, products, or both (shapes menus and Home). */
  offering: Offering;
  /** Names this business gave its departments (filled for the current business only). */
  departmentNames?: Partial<Record<DepartmentKey, string>>;
  /** Changes when the logo changes; null when there is no logo. */
  logoVersion: string | null;
};

export type Workspace = {
  myName: string | null;
  /** Changes when my profile photo changes; null when I have none. */
  myAvatarVersion: string | null;
  orgs: WorkspaceOrg[];
  /** The business to work in, or null when the person belongs to none. */
  org: WorkspaceOrg | null;
  access: Access | null;
  /** My running timer in the current business, shown in the top bar on every page. */
  runningTimer: RunningTimer | null;
  /** Unread chat messages, for the sidebar badge. */
  unreadChat: number;
};

/**
 * Everything every signed-in page needs, in ONE database transaction: me, my businesses and what I
 * may do in the current one. Before this, each page opened four separate transactions, each of
 * several round trips to the database, which is slow when the server is far from the database.
 */
export async function loadWorkspace(
  db: Db,
  actor: Actor,
  wantedOrgId: string | null,
): Promise<Workspace> {
  // Start inside the wanted business when there is one: the database rules still let me read all
  // my own memberships, and membership of the wanted business is checked below before it is used.
  const wanted = wantedOrgId && UUID.test(wantedOrgId) ? wantedOrgId : null;
  return withTenant(db, { orgId: wanted, userId: actor.userId }, async (tx) => {
    // my businesses and my own name and photo version, in one query
    const rows = await tx
      .select({
        id: organizations.id,
        name: organizations.name,
        roleKey: memberships.roleKey,
        customRoleName: customRoles.name,
        planKey: organizations.planKey,
        offering: organizations.offering,
        primaryColor: organizations.primaryColor,
        secondaryColor: organizations.secondaryColor,
        departments: activeDepartmentKeys(),
        // a short fingerprint instead of the logo itself (which can be ~100 KB)
        logoVersion: sql<string | null>`left(md5(${organizations.logoPng}), 10)`,
        myName: users.fullName,
        myAvatarVersion: sql<string | null>`left(md5(${users.avatarPng}), 10)`,
      })
      .from(users)
      .leftJoin(
        memberships,
        and(eq(memberships.userId, users.id), eq(memberships.status, "active")),
      )
      .leftJoin(organizations, eq(organizations.id, memberships.orgId))
      .leftJoin(customRoles, eq(customRoles.id, memberships.customRoleId))
      .where(eq(users.id, actor.userId))
      .orderBy(asc(memberships.createdAt));

    const myName = rows[0]?.myName ?? actor.name ?? null;
    const myAvatarVersion = rows[0]?.myAvatarVersion ?? null;
    const orgs: WorkspaceOrg[] = rows.flatMap((r) =>
      r.id && r.name && r.roleKey && r.planKey
        ? [
            {
              id: r.id,
              name: r.name,
              roleKey: r.roleKey,
              roleName: r.customRoleName,
              planKey: r.planKey,
              offering: isOffering(r.offering) ? r.offering : "both",
              primaryColor: r.primaryColor,
              secondaryColor: r.secondaryColor,
              departments: normalizeDepartments(r.departments),
              logoVersion: r.logoVersion,
            },
          ]
        : [],
    );

    const org = orgs.find((o) => o.id === wanted) ?? orgs[0] ?? null;
    if (!org)
      return {
        myName,
        myAvatarVersion,
        orgs,
        org: null,
        access: null,
        runningTimer: null,
        unreadChat: 0,
      };
    if (org.id !== wanted) await setTenantOrg(tx, org.id);

    // my role and extra permissions in that business, in one query
    const [m] = await tx
      .select({
        roleKey: memberships.roleKey,
        customId: customRoles.id,
        customName: customRoles.name,
        customPermissions: customRoles.permissions,
        grants: sql<
          string[]
        >`coalesce((select array_agg(g.permission_key) from ${memberPermissionGrants} g where g.org_id = ${org.id} and g.user_id = ${actor.userId}), '{}')`,
      })
      .from(memberships)
      .leftJoin(customRoles, eq(customRoles.id, memberships.customRoleId))
      .where(
        and(
          eq(memberships.orgId, org.id),
          eq(memberships.userId, actor.userId),
          eq(memberships.status, "active"),
        ),
      )
      .limit(1);
    if (!m || !isRoleKey(m.roleKey))
      return {
        myName,
        myAvatarVersion,
        orgs,
        org: null,
        access: null,
        runningTimer: null,
        unreadChat: 0,
      };
    const grants = new Set(m.grants.filter(isPermissionKey));
    const access: Access = {
      roleKey: m.roleKey,
      customRole: m.customId ? { id: m.customId, name: m.customName! } : null,
      permissions: effectivePermissionsIn(
        m.customId
          ? cleanCustomPermissions(m.customPermissions ?? {})
          : ROLE_PERMISSIONS[m.roleKey],
        grants,
        AUTHZ_OPTIONS,
      ),
    };
    const [runningTimer, unreadChat, names] = await Promise.all([
      loadRunningTimer(tx, org.id, actor.userId),
      access.permissions["project.task.read"]
        ? unreadChatCount(tx, actor.userId, org.id, access.permissions["project.project.read"])
        : 0,
      departmentNames(tx, org.id),
    ]);
    return {
      myName,
      myAvatarVersion,
      orgs,
      org: { ...org, departmentNames: names },
      access,
      runningTimer,
      unreadChat,
    };
  });
}
