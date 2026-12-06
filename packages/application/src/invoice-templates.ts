import {
  auditEvents,
  invoiceTemplates,
  organizations,
  withTenant,
  type Db,
  type Tx,
} from "@obd/db";
import {
  BUILT_IN_TEMPLATES,
  builtInTemplate,
  isHexColor,
  type InvoiceTemplate,
  type TemplateKind,
} from "@obd/domain";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { authorize } from "./authorization";
import { AppError } from "./errors";
import { isUuid, parseInput } from "./input";
import type { Actor } from "./organizations";

type Row = typeof invoiceTemplates.$inferSelect;

const fromRow = (r: Row): InvoiceTemplate => ({
  key: r.id,
  name: r.name,
  kind: r.kind as TemplateKind,
  title: r.title,
  accentColor: r.accentColor,
  showLogo: r.showLogo,
  showAmountInWords: r.showAmountInWords,
  defaultNotes: r.defaultNotes,
  footer: r.footer,
  builtIn: false,
});

/**
 * The template for `key` in this business: a built-in one, or a saved one. A key that no longer
 * exists (a deleted template) falls back to the standard invoice, so an invoice always has a look.
 */
export async function resolveTemplate(
  tx: Tx,
  orgId: string,
  key: string | null,
): Promise<InvoiceTemplate> {
  const builtIn = key ? builtInTemplate(key) : undefined;
  if (builtIn) return builtIn;
  if (key && isUuid(key)) {
    const [row] = await tx
      .select()
      .from(invoiceTemplates)
      .where(and(eq(invoiceTemplates.id, key), eq(invoiceTemplates.orgId, orgId)));
    if (row) return fromRow(row);
  }
  return BUILT_IN_TEMPLATES[0]!;
}

/** The key new invoices start with (Settings → Invoice templates → default). */
export async function defaultTemplateKey(tx: Tx, orgId: string): Promise<string> {
  const [org] = await tx
    .select({ key: organizations.defaultInvoiceTemplate })
    .from(organizations)
    .where(eq(organizations.id, orgId));
  return org?.key ?? "standard";
}

export type TemplateList = { templates: InvoiceTemplate[]; defaultKey: string; canManage: boolean };

/** The built-in templates, then the business's own, and which one is the default. */
export async function listInvoiceTemplates(
  db: Db,
  actor: Actor,
  orgId: string,
): Promise<TemplateList> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "finance.invoice.read");
    const canManage = await authorize(tx, actor, orgId, "finance.invoice.issue")
      .then(() => true)
      .catch(() => false);
    const rows = await tx
      .select()
      .from(invoiceTemplates)
      .where(eq(invoiceTemplates.orgId, orgId))
      .orderBy(asc(invoiceTemplates.name));
    const templates = [...BUILT_IN_TEMPLATES, ...rows.map(fromRow)];
    const saved = await defaultTemplateKey(tx, orgId);
    const defaultKey = templates.some((t) => t.key === saved) ? saved : "standard";
    return { templates, defaultKey, canManage };
  });
}

const optionalText = (max: number, message: string) =>
  z.preprocess(
    (v) => (typeof v === "string" ? v.trim() || null : (v ?? null)),
    z.string().max(max, message).nullable(),
  );
const flag = z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean());

export const templateInput = z.object({
  name: z.string().trim().min(2, "Give the template a name").max(60, "That name is too long"),
  kind: z.enum(["standard", "lk_vat"], "Choose what the template is based on"),
  title: z.preprocess(
    (v) => (typeof v === "string" ? v.trim() || "Invoice" : "Invoice"),
    z.string().max(40, "The title is too long"),
  ),
  accentColor: z.preprocess(
    (v) => (typeof v === "string" ? v.trim() || null : (v ?? null)),
    z.string().refine(isHexColor, "Pick a colour like #1e3a5f").nullable(),
  ),
  showLogo: flag,
  showAmountInWords: flag,
  defaultNotes: optionalText(1000, "The default notes are too long"),
  footer: optionalText(300, "The footer is too long"),
});

/** Owners, Admins and Finance Managers (who issue invoices) manage templates. */
const manage = (tx: Tx, actor: Actor, orgId: string) =>
  authorize(tx, actor, orgId, "finance.invoice.issue");

async function audit(
  tx: Tx,
  actor: Actor,
  orgId: string,
  action: string,
  id: string,
  data: object,
) {
  await tx.insert(auditEvents).values({
    orgId,
    actorType: "user",
    actorUserId: actor.userId,
    action,
    entityType: "invoice_template",
    entityId: id,
    data,
  });
}

/** Saves a new template (`id` null) or changes one. Built-in templates can't be changed. */
export async function saveInvoiceTemplate(
  db: Db,
  actor: Actor,
  orgId: string,
  id: string | null,
  input: unknown,
): Promise<{ id: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await manage(tx, actor, orgId);
    const data = parseInput(templateInput, input);
    if (id) {
      if (builtInTemplate(id)) {
        throw new AppError(
          "VALIDATION",
          "Built-in templates can't be changed. Make a copy instead.",
        );
      }
      const [row] = isUuid(id)
        ? await tx
            .update(invoiceTemplates)
            .set({ ...data, updatedAt: new Date() })
            .where(and(eq(invoiceTemplates.id, id), eq(invoiceTemplates.orgId, orgId)))
            .returning({ id: invoiceTemplates.id })
        : [];
      if (!row) throw new AppError("NOT_FOUND", "Template not found.");
      await audit(tx, actor, orgId, "finance.invoice_template_updated", id, { name: data.name });
      return { id };
    }
    const [row] = await tx
      .insert(invoiceTemplates)
      .values({ orgId, ...data, createdBy: actor.userId })
      .returning({ id: invoiceTemplates.id });
    await audit(tx, actor, orgId, "finance.invoice_template_created", row!.id, {
      name: data.name,
      kind: data.kind,
    });
    return { id: row!.id };
  });
}

/**
 * Deletes a saved template. Issued invoices keep the look they were issued with; drafts that used
 * it are drawn with the standard template. If it was the default, the standard template becomes it.
 */
export async function deleteInvoiceTemplate(
  db: Db,
  actor: Actor,
  orgId: string,
  id: string,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await manage(tx, actor, orgId);
    if (builtInTemplate(id))
      throw new AppError("VALIDATION", "Built-in templates can't be deleted.");
    const [row] = isUuid(id)
      ? await tx
          .delete(invoiceTemplates)
          .where(and(eq(invoiceTemplates.id, id), eq(invoiceTemplates.orgId, orgId)))
          .returning({ name: invoiceTemplates.name })
      : [];
    if (!row) throw new AppError("NOT_FOUND", "Template not found.");
    await tx
      .update(organizations)
      .set({ defaultInvoiceTemplate: "standard" })
      .where(and(eq(organizations.id, orgId), eq(organizations.defaultInvoiceTemplate, id)));
    await audit(tx, actor, orgId, "finance.invoice_template_deleted", id, { name: row.name });
  });
}

/** Chooses the template new invoices start with. */
export async function setDefaultInvoiceTemplate(
  db: Db,
  actor: Actor,
  orgId: string,
  key: string,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await manage(tx, actor, orgId);
    const k = String(key ?? "");
    const exists =
      Boolean(builtInTemplate(k)) ||
      (isUuid(k) &&
        (
          await tx
            .select({ id: invoiceTemplates.id })
            .from(invoiceTemplates)
            .where(and(eq(invoiceTemplates.id, k), eq(invoiceTemplates.orgId, orgId)))
        ).length > 0);
    if (!exists) throw new AppError("NOT_FOUND", "Template not found.");
    await tx
      .update(organizations)
      .set({ defaultInvoiceTemplate: k })
      .where(eq(organizations.id, orgId));
    await audit(tx, actor, orgId, "finance.invoice_template_default", orgId, { template: k });
  });
}
