import { auditEvents, organizations, withTenant, type Db } from "@obd/db";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { authorize, getAccess, type Access } from "./authorization";
import { AppError } from "./errors";
import type { Actor } from "./organizations";

export const renameOrganizationInput = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Business name is too short")
    .max(100, "Business name is too long"),
});

/** Example of the standard use-case shape: tenant transaction → authorize → validate → change → audit. */
export async function renameOrganization(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
): Promise<{ name: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "org.settings.update");

    const parsed = renameOrganizationInput.safeParse(input);
    if (!parsed.success) {
      throw new AppError("VALIDATION", parsed.error.issues[0]?.message ?? "Invalid input");
    }

    const [before] = await tx
      .select({ name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, orgId));
    await tx
      .update(organizations)
      .set({ name: parsed.data.name, updatedAt: new Date() })
      .where(eq(organizations.id, orgId));

    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "org.renamed",
      entityType: "organization",
      entityId: orgId,
      data: { from: before?.name ?? null, to: parsed.data.name },
    });
    return { name: parsed.data.name };
  });
}

/** What the actor can do in this org (for the UI). */
export async function getMyAccess(db: Db, actor: Actor, orgId: string): Promise<Access | null> {
  return withTenant(db, { orgId, userId: actor.userId }, (tx) => getAccess(tx, actor, orgId));
}
