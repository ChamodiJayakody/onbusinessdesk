import { randomUUID } from "node:crypto";
import {
  auditEvents,
  financeCategories,
  memberships,
  organizations,
  users,
  withTenant,
  type Db,
} from "@obd/db";
import { and, asc, eq, sql } from "drizzle-orm";
import { OFFERINGS } from "@obd/domain";
import { z } from "zod";
import { AppError } from "./errors";
import { brandingFromRow, parseBranding, type OrgBranding } from "./branding";
import { activeDepartmentKeys, saveDepartmentChoice } from "./departments";
import { DEFAULT_CATEGORIES } from "./finance-defaults";

/** Who is making the request. Comes from the verified login session, never from the browser form. */
/** The signed-in person. `name` is the name they gave when signing up (null if none). */
export type Actor = { userId: string; email: string; name?: string | null };

export const createOrganizationInput = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Business name is too short")
    .max(100, "Business name is too long"),
  /** What it sells; menus follow this. Left out: both. */
  offering: z.preprocess(
    (v) => (v === "" || v == null ? undefined : v),
    z.enum(OFFERINGS, "Choose what your business sells").default("both"),
  ),
});

export type OrgSummary = { id: string; name: string; roleKey: string; branding: OrgBranding };

const brandingColumns = {
  logoPng: organizations.logoPng,
  primaryColor: organizations.primaryColor,
  secondaryColor: organizations.secondaryColor,
  departments: activeDepartmentKeys(),
};

/**
 * Creates a business with the actor as its Owner (Blueprint ORG-01).
 * Profile, organisation, Owner membership and audit event are written in ONE transaction:
 * either all of them exist afterwards, or none do.
 */
export async function createOrganization(
  db: Db,
  actor: Actor,
  input: unknown,
): Promise<OrgSummary> {
  const parsed = createOrganizationInput.safeParse(input);
  if (!parsed.success) {
    throw new AppError("VALIDATION", parsed.error.issues[0]?.message ?? "Invalid input");
  }
  const branding = parseBranding(input);
  const orgId = randomUUID();

  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await tx
      .insert(users)
      .values({ id: actor.userId, email: actor.email, fullName: actor.name ?? null })
      .onConflictDoUpdate({
        target: users.id,
        // keep a name the person already set; fill it from sign-up if there was none
        set: {
          email: actor.email,
          fullName: sql`coalesce(${users.fullName}, excluded.full_name)`,
          updatedAt: new Date(),
        },
      });

    const [org] = await tx
      .insert(organizations)
      .values({
        id: orgId,
        name: parsed.data.name,
        offering: parsed.data.offering,
        logoPng: branding.logoPng,
        primaryColor: branding.primaryColor,
        secondaryColor: branding.secondaryColor,
      })
      .returning({ id: organizations.id, name: organizations.name });
    await saveDepartmentChoice(tx, orgId, branding.departments);

    await tx.insert(memberships).values({ orgId, userId: actor.userId, roleKey: "owner" });
    await tx.insert(financeCategories).values(DEFAULT_CATEGORIES.map((c) => ({ orgId, ...c })));

    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "org.created",
      entityType: "organization",
      entityId: orgId,
      data: { name: parsed.data.name, departments: branding.departments },
    });

    return { id: org!.id, name: org!.name, roleKey: "owner", branding };
  });
}

/** The businesses this user belongs to (for picking the active one and the org switcher). */
export async function listMyOrganizations(db: Db, actor: Actor): Promise<OrgSummary[]> {
  return withTenant(db, { orgId: null, userId: actor.userId }, (tx) =>
    tx
      .select({
        id: organizations.id,
        name: organizations.name,
        roleKey: memberships.roleKey,
        ...brandingColumns,
      })
      .from(memberships)
      .innerJoin(organizations, eq(organizations.id, memberships.orgId))
      .where(and(eq(memberships.userId, actor.userId), eq(memberships.status, "active")))
      .orderBy(asc(memberships.createdAt))
      .then((rows) =>
        rows.map(({ id, name, roleKey, ...b }) => ({
          id,
          name,
          roleKey,
          branding: brandingFromRow(b),
        })),
      ),
  );
}

/** Returns the org only if the actor is an active member of it; otherwise null. */
export async function getOrganizationForMember(
  db: Db,
  actor: Actor,
  orgId: string,
): Promise<OrgSummary | null> {
  if (!z.uuid().safeParse(orgId).success) return null;
  const rows = await withTenant(db, { orgId, userId: actor.userId }, (tx) =>
    tx
      .select({
        id: organizations.id,
        name: organizations.name,
        roleKey: memberships.roleKey,
        ...brandingColumns,
      })
      .from(memberships)
      .innerJoin(organizations, eq(organizations.id, memberships.orgId))
      .where(
        and(
          eq(memberships.orgId, orgId),
          eq(memberships.userId, actor.userId),
          eq(memberships.status, "active"),
        ),
      )
      .limit(1),
  );
  const row = rows[0];
  if (!row) return null;
  const { id, name, roleKey, ...b } = row;
  return { id, name, roleKey, branding: brandingFromRow(b) };
}
