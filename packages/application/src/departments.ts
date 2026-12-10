import {
  auditEvents,
  departments,
  memberships,
  users,
  withTenant,
  type Db,
  type Tx,
} from "@obd/db";
import {
  AVAILABLE_DEPARTMENTS,
  DEPARTMENTS,
  departmentInfo,
  displayName,
  isDepartmentKey,
  type DepartmentKey,
} from "@obd/domain";
import { and, eq, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { authorize } from "./authorization";
import { AppError } from "./errors";
import { optionalText, parseInput } from "./input";
import type { Actor } from "./organizations";
import type { Person } from "./tasks";

/**
 * Departments (Blueprint §18.2): one row per template per business, with its own name, a manager
 * and an on/off switch. Owners and Admins change them in Settings → Departments.
 */

/**
 * The switched-on department keys of each business, for a select from `organizations`. Null when
 * the business has no rows at all (then every template counts as on: see normalizeDepartments).
 * The outer column is written out in full: Drizzle drops the table name in single-table selects,
 * and a bare "id" would match the department's own id inside the subquery.
 */
export const activeDepartmentKeys = (): SQL<string[] | null> =>
  sql<
    string[] | null
  >`(select case when count(*) = 0 then null else coalesce(array_agg(d.key) filter (where d.active), '{}') end from ${departments} d where d.org_id = "organizations"."id")`;

/**
 * Writes a business's on/off choice: every template gets a row (with its default name the first
 * time), switched on when it is in `keys`. Names and managers already set are kept.
 */
export async function saveDepartmentChoice(tx: Tx, orgId: string, keys: readonly DepartmentKey[]) {
  const on = new Set(keys);
  await tx
    .insert(departments)
    .values(
      DEPARTMENTS.map((d) => ({
        orgId,
        key: d.key,
        name: d.title,
        active: d.required || on.has(d.key),
      })),
    )
    .onConflictDoUpdate({
      target: [departments.orgId, departments.key],
      set: { active: sql`excluded.active`, updatedAt: new Date() },
    });
}

/** The names a business gave its departments (only the ones it renamed differ from the default). */
export async function departmentNames(
  tx: Tx,
  orgId: string,
): Promise<Partial<Record<DepartmentKey, string>>> {
  const rows = await tx
    .select({ key: departments.key, name: departments.name })
    .from(departments)
    .where(eq(departments.orgId, orgId));
  return Object.fromEntries(rows.filter((r) => isDepartmentKey(r.key)).map((r) => [r.key, r.name]));
}

export type DepartmentRow = {
  key: DepartmentKey;
  name: string;
  defaultName: string;
  description: string;
  active: boolean;
  required: boolean;
  manager: Person | null;
};

/** The departments a business can manage today (those with pages), for Settings. */
export async function listDepartments(
  db: Db,
  actor: Actor,
  orgId: string,
): Promise<{ departments: DepartmentRow[]; people: Person[] }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "org.settings.read");
    const rows = await tx
      .select({
        key: departments.key,
        name: departments.name,
        active: departments.active,
        managerId: departments.managerUserId,
        managerName: users.fullName,
        managerEmail: users.email,
      })
      .from(departments)
      .leftJoin(users, eq(users.id, departments.managerUserId))
      .where(eq(departments.orgId, orgId));
    const byKey = new Map(rows.map((r) => [r.key, r]));
    const people = (
      await tx
        .select({ userId: users.id, fullName: users.fullName, email: users.email })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(and(eq(memberships.orgId, orgId), eq(memberships.status, "active")))
    )
      .map((p) => ({ userId: p.userId, name: displayName(p.fullName, p.email) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return {
      people,
      departments: AVAILABLE_DEPARTMENTS.map((d) => {
        const r = byKey.get(d.key);
        return {
          key: d.key,
          name: r?.name ?? d.title,
          defaultName: d.title,
          description: d.description,
          // no rows at all = every template on
          active: d.required || (r ? r.active : rows.length === 0),
          required: d.required,
          manager:
            r?.managerId && r.managerEmail
              ? { userId: r.managerId, name: displayName(r.managerName, r.managerEmail) }
              : null,
        };
      }),
    };
  });
}

const updateInput = z.object({
  name: optionalText(60),
  managerUserId: z.preprocess(
    (v) => (v === "" || v == null ? null : v),
    z.uuid("Choose someone from the team").nullable(),
  ),
  active: z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean()),
});

/** Renames a department, sets (or clears) its manager and switches it on or off. */
export async function updateDepartment(
  db: Db,
  actor: Actor,
  orgId: string,
  key: string,
  input: unknown,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "org.settings.update");
    if (!isDepartmentKey(key) || !departmentInfo(key).available)
      throw new AppError("NOT_FOUND", "Department not found.");
    const info = departmentInfo(key);
    const q = parseInput(updateInput, input);
    if (info.required && !q.active)
      throw new AppError("VALIDATION", `${info.title} can't be switched off.`);
    if (q.managerUserId) {
      const [m] = await tx
        .select({ id: memberships.userId })
        .from(memberships)
        .where(
          and(
            eq(memberships.orgId, orgId),
            eq(memberships.userId, q.managerUserId),
            eq(memberships.status, "active"),
          ),
        );
      if (!m) throw new AppError("VALIDATION", "The manager must be someone on the team.");
    }
    // make sure every template has its row (businesses made before departments had rows)
    const [{ n } = { n: 0 }] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(departments)
      .where(eq(departments.orgId, orgId));
    if (n === 0)
      await saveDepartmentChoice(
        tx,
        orgId,
        DEPARTMENTS.map((d) => d.key),
      );
    const name = q.name ?? info.title;
    await tx
      .insert(departments)
      .values({ orgId, key, name, managerUserId: q.managerUserId, active: q.active })
      .onConflictDoUpdate({
        target: [departments.orgId, departments.key],
        set: { name, managerUserId: q.managerUserId, active: q.active, updatedAt: new Date() },
      });
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "org.department_updated",
      entityType: "organization",
      entityId: orgId,
      data: { key, name, managerUserId: q.managerUserId, active: q.active },
    });
  });
}
