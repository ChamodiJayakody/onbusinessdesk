import {
  auditEvents,
  contacts,
  financeEntries,
  items,
  stockMoves,
  users,
  withTenant,
  type Db,
  type Tx,
} from "@obd/db";
import { Money } from "@obd/domain";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { authorize } from "./authorization";
import { ensureCategory } from "./counter";
import { AppError } from "./errors";
import { isUuid, optionalDate, parseInput } from "./input";
import { baseCurrency } from "./invoices";
import type { Actor } from "./organizations";

/**
 * Inventory (Logistics): how many of each product the business has. Stock on hand is the sum of
 * its stock moves: received (in), sold at the counter (sale), a sale undone (undo), or corrected
 * by hand (adjust). Counting starts for a product when stock is first received or counted.
 */

export type StockState = "untracked" | "ok" | "low" | "out";

export type StockRow = {
  id: string;
  name: string;
  unit: string | null;
  imageVersion: string | null;
  tracked: boolean;
  onHand: number;
  lowStockAt: number | null;
  state: StockState;
  lastMoveOn: string | null;
};

export type StockMove = {
  id: string;
  itemId: string;
  itemName: string;
  kind: "in" | "sale" | "undo" | "adjust";
  quantity: number;
  movedOn: string;
  note: string | null;
  supplierName: string | null;
  cost: string | null;
  by: string | null;
  createdAt: Date;
};

export type Inventory = {
  currency: string;
  products: StockRow[];
  low: number;
  out: number;
  canManage: boolean;
};

export const stockState = (tracked: boolean, onHand: number, lowAt: number | null): StockState =>
  !tracked ? "untracked" : onHand <= 0 ? "out" : lowAt !== null && onHand <= lowAt ? "low" : "ok";

/** Stock on hand of one product, read inside a transaction (after locking the item). */
export async function onHand(tx: Tx, itemId: string): Promise<number> {
  const [r] = await tx
    .select({ n: sql<number>`coalesce(sum(${stockMoves.quantity}), 0)::int` })
    .from(stockMoves)
    .where(eq(stockMoves.itemId, itemId));
  return r?.n ?? 0;
}

async function canManage(tx: Tx, actor: Actor, orgId: string): Promise<boolean> {
  return Boolean(await authorize(tx, actor, orgId, "logistics.stock.manage").catch(() => null));
}

/** A product of this business, locked so two people can't change its stock at once. */
async function lockProduct(tx: Tx, orgId: string, itemId: unknown) {
  if (typeof itemId !== "string" || !isUuid(itemId))
    throw new AppError("VALIDATION", "Choose a product");
  const [item] = await tx
    .select()
    .from(items)
    .where(and(eq(items.id, itemId), eq(items.orgId, orgId)))
    .for("update");
  if (!item || item.kind !== "product")
    throw new AppError("NOT_FOUND", "That product isn't on the list.");
  return item;
}

export async function getInventory(db: Db, actor: Actor, orgId: string): Promise<Inventory> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "logistics.stock.read");
    const rows = await tx
      .select({
        id: items.id,
        name: items.name,
        unit: items.unit,
        tracked: items.trackStock,
        lowStockAt: items.lowStockAt,
        imageVersion: sql<
          string | null
        >`case when "items"."image_png" is null then null else left(md5("items"."image_png"), 10) end`,
        onHand: sql<number>`(select coalesce(sum(m.quantity), 0)::int from stock_moves m where m.item_id = "items"."id")`,
        lastMoveOn: sql<
          string | null
        >`(select max(m.moved_on)::text from stock_moves m where m.item_id = "items"."id")`,
      })
      .from(items)
      .where(and(eq(items.orgId, orgId), eq(items.kind, "product"), isNull(items.archivedAt)))
      .orderBy(sql`lower(${items.name})`);
    const products = rows.map((r) => ({
      ...r,
      state: stockState(r.tracked, r.onHand, r.lowStockAt),
    }));
    return {
      currency: await baseCurrency(tx, orgId),
      products,
      low: products.filter((p) => p.state === "low").length,
      out: products.filter((p) => p.state === "out").length,
      canManage: await canManage(tx, actor, orgId),
    };
  });
}

/** Stock history, newest first (one product, or all). */
export async function listStockMoves(
  db: Db,
  actor: Actor,
  orgId: string,
  opts: { itemId?: string; limit?: number } = {},
): Promise<StockMove[]> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "logistics.stock.read");
    const currency = await baseCurrency(tx, orgId);
    const where = [eq(stockMoves.orgId, orgId)];
    if (opts.itemId && isUuid(opts.itemId)) where.push(eq(stockMoves.itemId, opts.itemId));
    const rows = await tx
      .select({
        id: stockMoves.id,
        itemId: stockMoves.itemId,
        itemName: items.name,
        kind: stockMoves.kind,
        quantity: stockMoves.quantity,
        movedOn: stockMoves.movedOn,
        note: stockMoves.note,
        supplierName: contacts.name,
        costMinor: stockMoves.costMinor,
        by: users.fullName,
        createdAt: stockMoves.createdAt,
      })
      .from(stockMoves)
      .innerJoin(items, eq(items.id, stockMoves.itemId))
      .leftJoin(contacts, eq(contacts.id, stockMoves.supplierId))
      .leftJoin(users, eq(users.id, stockMoves.createdBy))
      .where(and(...where))
      .orderBy(desc(stockMoves.createdAt))
      .limit(Math.min(opts.limit ?? 200, 500));
    return rows.map((r) => ({
      ...r,
      kind: r.kind as StockMove["kind"],
      cost: r.costMinor === null ? null : Money.of(r.costMinor, currency).toDecimalString(),
    }));
  });
}

const receiveInput = z.object({
  itemId: z.string(),
  quantity: z.preprocess(
    (v) => (v === "" || v == null ? undefined : Number(v)),
    z
      .number("Enter how many came in")
      .int("Enter a whole number")
      .min(1, "At least one")
      .max(1000000, "That's too many at once"),
  ),
  supplierId: z.preprocess(
    (v) => (v === "" || v == null ? null : v),
    z.string().refine(isUuid, "Choose a supplier").nullable(),
  ),
  cost: z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().optional()),
  movedOn: optionalDate,
  note: z.preprocess(
    (v) => (typeof v === "string" && v.trim() ? v.trim() : null),
    z.string().max(500, "Keep the note under 500 characters").nullable(),
  ),
});

/**
 * Stock coming in (from a supplier). With a cost, the payment is recorded as an expense too
 * ("Stock purchases"), so the books match. Counting starts for the product if it hadn't.
 */
export async function receiveStock(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
  today: string,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "logistics.stock.manage");
    const data = parseInput(receiveInput, input);
    const item = await lockProduct(tx, orgId, data.itemId);
    const currency = await baseCurrency(tx, orgId);
    let costMinor: bigint | null = null;
    if (data.cost) {
      try {
        costMinor = Money.parse(data.cost.replace(/,/g, ""), currency).minor;
      } catch {
        throw new AppError("VALIDATION", "Enter what it cost as a number, e.g. 12500");
      }
      if (costMinor < 0n) throw new AppError("VALIDATION", "The cost can't be below zero");
    }
    if (data.supplierId) {
      const [s] = await tx
        .select({ id: contacts.id })
        .from(contacts)
        .where(and(eq(contacts.id, data.supplierId), eq(contacts.orgId, orgId)));
      if (!s) throw new AppError("VALIDATION", "Choose a supplier from the list");
    }
    const day = data.movedOn ?? today;
    let entryId: string | null = null;
    if (costMinor !== null && costMinor > 0n) {
      const [entry] = await tx
        .insert(financeEntries)
        .values({
          orgId,
          kind: "expense",
          entryDate: day,
          amountMinor: costMinor,
          currency,
          categoryId: await ensureCategory(tx, orgId, "expense", "Stock purchases"),
          contactId: data.supplierId,
          description: `Stock in: ${data.quantity} × ${item.name}`,
          reference: "Inventory",
          createdBy: actor.userId,
        })
        .returning({ id: financeEntries.id });
      entryId = entry!.id;
    }
    await tx.insert(stockMoves).values({
      orgId,
      itemId: item.id,
      kind: "in",
      quantity: data.quantity,
      movedOn: day,
      note: data.note,
      supplierId: data.supplierId,
      costMinor,
      financeEntryId: entryId,
      createdBy: actor.userId,
    });
    if (!item.trackStock)
      await tx
        .update(items)
        .set({ trackStock: true, updatedAt: new Date() })
        .where(eq(items.id, item.id));
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "logistics.stock_received",
      entityType: "item",
      entityId: item.id,
      data: { name: item.name, quantity: data.quantity, costMinor: costMinor?.toString() ?? null },
    });
  });
}

const adjustInput = z.object({
  itemId: z.string(),
  counted: z.preprocess(
    (v) => (v === "" || v == null ? undefined : Number(v)),
    z
      .number("Enter how many you have now")
      .int("Enter a whole number")
      .min(0, "It can't be below zero")
      .max(1000000, "That's too many"),
  ),
  note: z.preprocess(
    (v) => (typeof v === "string" ? v.trim() : ""),
    z
      .string()
      .min(2, "Say why the count changed (e.g. recount, damaged)")
      .max(500, "Keep the note under 500 characters"),
  ),
});

/** Sets the count to what is really there (a recount, damage, loss), with the reason. */
export async function adjustStock(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
  today: string,
): Promise<{ change: number }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "logistics.stock.manage");
    const data = parseInput(adjustInput, input);
    const item = await lockProduct(tx, orgId, data.itemId);
    const change = data.counted - (await onHand(tx, item.id));
    if (change !== 0)
      await tx.insert(stockMoves).values({
        orgId,
        itemId: item.id,
        kind: "adjust",
        quantity: change,
        movedOn: today,
        note: data.note,
        createdBy: actor.userId,
      });
    if (!item.trackStock)
      await tx
        .update(items)
        .set({ trackStock: true, updatedAt: new Date() })
        .where(eq(items.id, item.id));
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "logistics.stock_adjusted",
      entityType: "item",
      entityId: item.id,
      data: { name: item.name, counted: data.counted, change, note: data.note },
    });
    return { change };
  });
}

const settingsInput = z.object({
  itemId: z.string(),
  trackStock: z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean()),
  lowStockAt: z.preprocess(
    (v) => (v === "" || v == null ? null : Number(v)),
    z
      .number("Enter a number")
      .int("Enter a whole number")
      .min(0, "It can't be below zero")
      .max(1000000, "That's too many")
      .nullable(),
  ),
});

/** Whether a product's stock is counted, and when to warn that it's running low. */
export async function setStockSettings(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "logistics.stock.manage");
    const data = parseInput(settingsInput, input);
    const item = await lockProduct(tx, orgId, data.itemId);
    await tx
      .update(items)
      .set({ trackStock: data.trackStock, lowStockAt: data.lowStockAt, updatedAt: new Date() })
      .where(eq(items.id, item.id));
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "logistics.stock_settings",
      entityType: "item",
      entityId: item.id,
      data: { name: item.name, trackStock: data.trackStock, lowStockAt: data.lowStockAt },
    });
  });
}
