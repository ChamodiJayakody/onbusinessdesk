import {
  auditEvents,
  contacts,
  financeEntries,
  invoices,
  projectMembers,
  projects,
  withTenant,
  type Db,
} from "@obd/db";
import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import { checkLogoDataUrl, cleanTin } from "@obd/domain";
import { z } from "zod";
import { authorize } from "./authorization";
import { AppError } from "./errors";
import { emitEvent } from "./webhooks";
import { isUuid, optionalEmail, optionalText, parseInput } from "./input";
import type { Actor } from "./organizations";

export const contactInput = z.object({
  kind: z.enum(["client", "supplier"]).default("client"),
  name: z.string().trim().min(2, "Name is too short").max(120, "Name is too long"),
  email: optionalEmail,
  phone: optionalText(40),
  address: optionalText(300),
  /** The client's TIN for tax invoices: 9 digits (spaces and dashes are ignored). */
  tin: z
    .preprocess(
      (v) => (typeof v === "string" ? cleanTin(v) || null : (v ?? null)),
      z
        .string()
        .regex(/^[0-9]{9}$/, "A TIN has 9 digits")
        .nullable(),
    )
    .default(null),
  notes: optionalText(2000),
});

export type Contact = {
  id: string;
  kind: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  tin: string | null;
  notes: string | null;
  /** Changes when the logo changes (for the logo URL); null when there is no logo. */
  logoVersion: string | null;
  /** The colour of the client's newest open project (a client takes its project's colour). */
  color: string | null;
};

const columns = {
  id: contacts.id,
  kind: contacts.kind,
  name: contacts.name,
  email: contacts.email,
  phone: contacts.phone,
  address: contacts.address,
  tin: contacts.tin,
  notes: contacts.notes,
  logoVersion: sql<
    string | null
  >`case when "contacts"."logo_png" is null then null else floor(extract(epoch from "contacts"."updated_at"))::text end`,
  color: sql<
    string | null
  >`(select p.color from projects p where p.client_id = "contacts"."id" and p.status <> 'archived' order by p.created_at desc limit 1)`,
};

export async function createContact(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
): Promise<Contact> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "crm.contact.create");
    const data = parseInput(contactInput, input);
    const [row] = await tx
      .insert(contacts)
      .values({ orgId, ...data, createdBy: actor.userId })
      .returning(columns);
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "contact.created",
      entityType: "contact",
      entityId: row!.id,
      data: { name: data.name, kind: data.kind },
    });
    await emitEvent(tx, orgId, "contact.created", {
      id: row!.id,
      name: data.name,
      kind: data.kind,
    });
    return row!;
  });
}

export async function updateContact(
  db: Db,
  actor: Actor,
  orgId: string,
  contactId: string,
  input: unknown,
): Promise<Contact> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "crm.contact.update");
    const data = parseInput(contactInput, input);
    const [row] = isUuid(contactId)
      ? await tx
          .update(contacts)
          .set({ ...data, updatedAt: new Date() })
          .where(and(eq(contacts.id, contactId), eq(contacts.orgId, orgId)))
          .returning(columns)
      : [];
    if (!row) throw new AppError("NOT_FOUND", "Contact not found.");
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "contact.updated",
      entityType: "contact",
      entityId: contactId,
      data: { name: data.name },
    });
    return row;
  });
}

/** A contact can only be deleted while nothing is linked to it. */
export async function deleteContact(
  db: Db,
  actor: Actor,
  orgId: string,
  contactId: string,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "crm.contact.delete");
    if (!isUuid(contactId)) throw new AppError("NOT_FOUND", "Contact not found.");
    const [linked] = await tx
      .select({ n: count() })
      .from(projects)
      .where(and(eq(projects.orgId, orgId), eq(projects.clientId, contactId)));
    if ((linked?.n ?? 0) > 0) {
      throw new AppError(
        "CONFLICT",
        "This contact has projects. Move or delete those projects first.",
      );
    }
    const [money] = await tx
      .select({ n: count() })
      .from(financeEntries)
      .where(and(eq(financeEntries.orgId, orgId), eq(financeEntries.contactId, contactId)));
    if ((money?.n ?? 0) > 0) {
      throw new AppError(
        "CONFLICT",
        "This contact has income or expense records, so it can't be deleted.",
      );
    }
    const [billed] = await tx
      .select({ n: count() })
      .from(invoices)
      .where(and(eq(invoices.orgId, orgId), eq(invoices.contactId, contactId)));
    if ((billed?.n ?? 0) > 0) {
      throw new AppError("CONFLICT", "This contact has invoices, so it can't be deleted.");
    }
    const [gone] = await tx
      .delete(contacts)
      .where(and(eq(contacts.id, contactId), eq(contacts.orgId, orgId)))
      .returning({ name: contacts.name });
    if (!gone) throw new AppError("NOT_FOUND", "Contact not found.");
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "contact.deleted",
      entityType: "contact",
      entityId: contactId,
      data: { name: gone.name },
    });
  });
}

/** Everyone with ALL scope sees every contact. With PROJ scope (Members): only clients of their projects. */
export async function listContacts(db: Db, actor: Actor, orgId: string): Promise<Contact[]> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const scope = await authorize(tx, actor, orgId, "crm.contact.read");
    if (scope === "ALL") {
      return tx
        .select(columns)
        .from(contacts)
        .where(eq(contacts.orgId, orgId))
        .orderBy(asc(contacts.name));
    }
    const mine = await tx
      .select({ clientId: projects.clientId })
      .from(projectMembers)
      .innerJoin(projects, eq(projects.id, projectMembers.projectId))
      .where(and(eq(projectMembers.orgId, orgId), eq(projectMembers.userId, actor.userId)));
    const ids = [...new Set(mine.map((r) => r.clientId).filter((id): id is string => id !== null))];
    if (ids.length === 0) return [];
    return tx
      .select(columns)
      .from(contacts)
      .where(inArray(contacts.id, ids))
      .orderBy(asc(contacts.name));
  });
}

export async function getContact(
  db: Db,
  actor: Actor,
  orgId: string,
  contactId: string,
): Promise<Contact> {
  const all = await listContacts(db, actor, orgId);
  const found = all.find((c) => c.id === contactId);
  if (!found) throw new AppError("NOT_FOUND", "Contact not found.");
  return found;
}

/** Sets or removes a client's logo: a 256 x 256 PNG made by the cropper in the browser. */
export async function setContactLogo(
  db: Db,
  actor: Actor,
  orgId: string,
  contactId: string,
  logoPng: string | null,
): Promise<void> {
  const value = logoPng?.trim() || null;
  if (value) {
    const check = checkLogoDataUrl(value);
    if (!check.ok) throw new AppError("VALIDATION", check.reason);
  }
  await getContact(db, actor, orgId, contactId); // must be one this person can see
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "crm.contact.update");
    await tx
      .update(contacts)
      .set({ logoPng: value, updatedAt: new Date() })
      .where(and(eq(contacts.id, contactId), eq(contacts.orgId, orgId)));
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: value ? "contact.logo_set" : "contact.logo_removed",
      entityType: "contact",
      entityId: contactId,
      data: {},
    });
  });
}

/** A client's logo (a PNG data URL), only for people who can see that client. */
export async function getContactLogo(
  db: Db,
  actor: Actor,
  orgId: string,
  contactId: string,
): Promise<string | null> {
  await getContact(db, actor, orgId, contactId);
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const [row] = await tx
      .select({ logo: contacts.logoPng })
      .from(contacts)
      .where(and(eq(contacts.id, contactId), eq(contacts.orgId, orgId)));
    return row?.logo ?? null;
  });
}
