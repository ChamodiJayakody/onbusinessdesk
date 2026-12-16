import { auditEvents, items, withTenant, type Db, type Tx } from "@obd/db";
import { createHash } from "node:crypto";
import {
  checkLogoDataUrl,
  formatTaxRate,
  InvoiceMathError,
  Money,
  parseTaxRate,
  parseUnitPrice,
} from "@obd/domain";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { authorize } from "./authorization";
import { AppError } from "./errors";
import { isUuid, optionalText, parseInput } from "./input";
import { baseCurrency } from "./invoices";
import type { Actor } from "./organizations";

/**
 * Products and services: saved lines for quotes and invoices. Anyone who can see invoices can
 * pick from the list; people who write invoices for the whole business (finance.invoice.create,
 * scope ALL) keep it up to date.
 */

export type Item = {
  id: string;
  kind: "service" | "product";
  name: string;
  description: string | null;
  unit: string | null;
  /** "12500.00" in the business's currency */
  unitPrice: string;
  /** "18" (%), "0" for none */
  taxRate: string;
  archived: boolean;
  /** Changes when the picture changes; null when there is none. */
  imageVersion: string | null;
};

const itemInput = z.object({
  kind: z.enum(["service", "product"], "Choose service or product").default("service"),
  name: z.string().trim().min(1, "Give it a name").max(120, "Keep the name under 120 characters"),
  description: optionalText(500),
  unit: optionalText(30),
  unitPrice: z.string().trim().min(1, "Enter a price"),
  taxRate: z.string().trim().default(""),
});

function priced(data: z.output<typeof itemInput>) {
  try {
    return {
      unitPriceMinor: parseUnitPrice(data.unitPrice),
      taxRateBp: parseTaxRate(data.taxRate),
    };
  } catch (e) {
    if (e instanceof InvoiceMathError) throw new AppError("VALIDATION", e.message);
    throw e;
  }
}

async function requireManage(tx: Tx, actor: Actor, orgId: string) {
  const scope = await authorize(tx, actor, orgId, "finance.invoice.create");
  if (scope !== "ALL") {
    throw new AppError(
      "FORBIDDEN",
      "Only people who invoice for the whole business can change this list.",
    );
  }
}

/** A unique-name clash (Postgres 23505), which drizzle wraps in its own error as `cause`. */
const duplicate = (e: unknown): boolean => {
  const err = e as { code?: string; cause?: unknown } | null;
  return err?.code === "23505" || (err?.cause !== undefined && duplicate(err.cause));
};

/** The list, A to Z. Archived ones only when asked (they stay on old quotes and invoices). */
export async function listItems(
  db: Db,
  actor: Actor,
  orgId: string,
  opts: { includeArchived?: boolean } = {},
): Promise<{ items: Item[]; currency: string; canManage: boolean }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "finance.invoice.read");
    const createScope = await authorize(tx, actor, orgId, "finance.invoice.create").catch(
      () => null,
    );
    const currency = await baseCurrency(tx, orgId);
    const rows = await tx
      .select()
      .from(items)
      .where(
        and(eq(items.orgId, orgId), opts.includeArchived ? undefined : isNull(items.archivedAt)),
      )
      .orderBy(asc(sql`lower(${items.name})`));
    return {
      currency,
      canManage: createScope === "ALL",
      items: rows.map((r) => ({
        id: r.id,
        kind: r.kind as Item["kind"],
        name: r.name,
        description: r.description,
        unit: r.unit,
        unitPrice: Money.of(r.unitPriceMinor, currency).toDecimalString(),
        taxRate: formatTaxRate(r.taxRateBp),
        archived: r.archivedAt !== null,
        imageVersion: r.imagePng ? imageVersion(r.imagePng) : null,
      })),
    };
  });
}

export async function createItem(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
): Promise<{ id: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await requireManage(tx, actor, orgId);
    const data = parseInput(itemInput, input);
    const [row] = await tx
      .insert(items)
      .values({
        orgId,
        kind: data.kind,
        name: data.name,
        description: data.description,
        unit: data.unit,
        ...priced(data),
        // every product lives in Inventory from the start (0 on hand until stock comes in), so
        // nothing can be sold that the stock list doesn't know about
        trackStock: data.kind === "product",
        createdBy: actor.userId,
      })
      .returning({ id: items.id })
      .catch((e) => {
        if (duplicate(e))
          throw new AppError("CONFLICT", "There is already an item with that name.");
        throw e;
      });
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "finance.item_created",
      entityType: "item",
      entityId: row!.id,
      data: { name: data.name },
    });
    return { id: row!.id };
  });
}

export async function updateItem(
  db: Db,
  actor: Actor,
  orgId: string,
  itemId: string,
  input: unknown,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await requireManage(tx, actor, orgId);
    const data = parseInput(itemInput, input);
    const done = isUuid(itemId)
      ? await tx
          .update(items)
          .set({
            kind: data.kind,
            name: data.name,
            description: data.description,
            unit: data.unit,
            ...priced(data),
            updatedAt: new Date(),
          })
          .where(and(eq(items.id, itemId), eq(items.orgId, orgId)))
          .returning({ id: items.id })
          .catch((e) => {
            if (duplicate(e))
              throw new AppError("CONFLICT", "There is already an item with that name.");
            throw e;
          })
      : [];
    if (done.length === 0) throw new AppError("NOT_FOUND", "Item not found.");
  });
}

/** Archived items disappear from the pickers; quotes and invoices that used them keep their lines. */
export async function setItemArchived(
  db: Db,
  actor: Actor,
  orgId: string,
  itemId: string,
  archived: boolean,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await requireManage(tx, actor, orgId);
    const done = isUuid(itemId)
      ? await tx
          .update(items)
          .set({ archivedAt: archived ? new Date() : null, updatedAt: new Date() })
          .where(and(eq(items.id, itemId), eq(items.orgId, orgId)))
          .returning({ id: items.id })
      : [];
    if (done.length === 0) throw new AppError("NOT_FOUND", "Item not found.");
  });
}

/** A short fingerprint of a picture, for its URL (so a new picture is a new URL). */
function imageVersion(png: string): string {
  return createHash("md5").update(png).digest("hex").slice(0, 10);
}

/** Sets or removes a product's picture (a 256 x 256 PNG from the cropper). */
export async function setItemImage(
  db: Db,
  actor: Actor,
  orgId: string,
  itemId: string,
  imagePng: string | null,
): Promise<void> {
  const value = imagePng?.trim() || null;
  if (value) {
    const check = checkLogoDataUrl(value);
    if (!check.ok) throw new AppError("VALIDATION", check.reason);
  }
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await requireManage(tx, actor, orgId);
    const [row] = isUuid(itemId)
      ? await tx
          .update(items)
          .set({ imagePng: value, updatedAt: new Date() })
          .where(and(eq(items.id, itemId), eq(items.orgId, orgId)))
          .returning({ id: items.id, name: items.name })
      : [];
    if (!row) throw new AppError("NOT_FOUND", "That item isn't on the list.");
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: value ? "finance.item_image_set" : "finance.item_image_removed",
      entityType: "item",
      entityId: row.id,
      data: { name: row.name },
    });
  });
}

/** A product's picture, for people who see the price list or sell at the counter. */
export async function getItemImage(
  db: Db,
  actor: Actor,
  orgId: string,
  itemId: string,
): Promise<string | null> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const canSee =
      (await authorize(tx, actor, orgId, "finance.invoice.read").catch(() => null)) ||
      (await authorize(tx, actor, orgId, "sales.sale.record").catch(() => null));
    if (!canSee) throw new AppError("FORBIDDEN", "You can't see the price list.");
    if (!isUuid(itemId)) return null;
    const [row] = await tx
      .select({ png: items.imagePng })
      .from(items)
      .where(and(eq(items.id, itemId), eq(items.orgId, orgId)));
    return row?.png ?? null;
  });
}
