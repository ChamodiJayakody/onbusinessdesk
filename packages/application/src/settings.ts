import { auditEvents, organizations, withTenant, type Db } from "@obd/db";
import { eq } from "drizzle-orm";
import { cleanTin, OFFERINGS } from "@obd/domain";
import { z } from "zod";
import { authorize, getAccess, type Access } from "./authorization";
import { AppError } from "./errors";
import { parseInput } from "./input";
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

export type TaxSettings = {
  vatRegistered: boolean;
  tin: string | null;
  address: string | null;
  phone: string | null;
  invoiceSeriesCode: string;
};

const taxSettingsInput = z
  .object({
    vatRegistered: z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean()),
    tin: z.preprocess(
      (v) => (typeof v === "string" ? cleanTin(v) || null : (v ?? null)),
      z
        .string()
        .regex(/^[0-9]{9}$/, "A TIN has 9 digits")
        .nullable(),
    ),
    address: z.preprocess(
      (v) => (typeof v === "string" ? v.trim() || null : (v ?? null)),
      z.string().max(300, "The address is too long").nullable(),
    ),
    phone: z.preprocess(
      (v) => (typeof v === "string" ? v.trim() || null : (v ?? null)),
      z.string().max(40, "The phone number is too long").nullable(),
    ),
    invoiceSeriesCode: z.preprocess(
      (v) => (typeof v === "string" ? v.trim().toUpperCase() || "MAIN" : "MAIN"),
      z.string().regex(/^[A-Z0-9]{1,15}$/, "The series code is 1 to 15 letters or digits"),
    ),
  })
  .refine((v) => !v.vatRegistered || (v.tin && v.address), {
    message: "A VAT registered business needs its TIN and address on every tax invoice.",
  });

/** The business's tax details (Settings → Tax). */
export async function getTaxSettings(db: Db, actor: Actor, orgId: string): Promise<TaxSettings> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "org.settings.read");
    const [row] = await tx
      .select({
        vatRegistered: organizations.vatRegistered,
        tin: organizations.tin,
        address: organizations.address,
        phone: organizations.phone,
        invoiceSeriesCode: organizations.invoiceSeriesCode,
      })
      .from(organizations)
      .where(eq(organizations.id, orgId));
    if (!row) throw new AppError("NOT_FOUND", "Business not found.");
    return row;
  });
}

/**
 * Turns Sri Lankan VAT on or off and sets the details every tax invoice prints. Invoices already
 * issued keep what they printed; only invoices issued from now on change.
 */
export async function updateTaxSettings(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
): Promise<TaxSettings> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "org.settings.update");
    const parsed = taxSettingsInput.safeParse(input ?? {});
    if (!parsed.success) {
      throw new AppError("VALIDATION", parsed.error.issues[0]?.message ?? "Invalid tax settings");
    }
    await tx
      .update(organizations)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(organizations.id, orgId));
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "org.tax_settings_updated",
      entityType: "organization",
      entityId: orgId,
      data: parsed.data,
    });
    return parsed.data;
  });
}

/** Settings → Time tracking: how this business usually charges clients for work. */
export async function getTimeBilling(
  db: Db,
  actor: Actor,
  orgId: string,
): Promise<{ timeBilling: "hourly" | "fixed" }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "org.settings.read");
    const [org] = await tx
      .select({ timeBilling: organizations.timeBilling })
      .from(organizations)
      .where(eq(organizations.id, orgId));
    return { timeBilling: org?.timeBilling === "hourly" ? "hourly" : "fixed" };
  });
}

export async function updateTimeBilling(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "org.settings.update");
    const { timeBilling } = parseInput(
      z.object({ timeBilling: z.enum(["hourly", "fixed"], "Choose how you charge clients") }),
      input,
    );
    await tx
      .update(organizations)
      .set({ timeBilling, updatedAt: new Date() })
      .where(eq(organizations.id, orgId));
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "org.time_billing_changed",
      entityType: "organization",
      entityId: orgId,
      data: { timeBilling },
    });
  });
}

/** What the business sells (services, products or both): shapes the menus and Home. */
export async function updateOffering(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "org.settings.update");
    const { offering } = parseInput(
      z.object({ offering: z.enum(OFFERINGS, "Choose what your business sells") }),
      input,
    );
    await tx
      .update(organizations)
      .set({ offering, updatedAt: new Date() })
      .where(eq(organizations.id, orgId));
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "org.offering_changed",
      entityType: "organization",
      entityId: orgId,
      data: { offering },
    });
  });
}
