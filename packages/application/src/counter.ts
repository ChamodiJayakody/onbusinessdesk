import {
  auditEvents,
  financeCategories,
  financeEntries,
  items,
  itemSales,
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
import { onHand } from "./inventory";
import { AppError } from "./errors";
import { emitEvent } from "./webhooks";
import { isUuid, parseInput } from "./input";
import { baseCurrency } from "./invoices";
import type { Actor } from "./organizations";

/**
 * The sales counter: for businesses that sell products (a book shop). Each product has a button;
 * pressing it records "sold N" at today's price. Every sale is also an income record, so the
 * money totals stay right, and (once stock is kept) a stock movement. People with
 * sales.sale.record use it; a sale can be undone the same day by whoever recorded it, or by
 * someone who may delete money records.
 */

export type CounterProduct = {
  id: string;
  name: string;
  unit: string | null;
  /** Price per item including tax, e.g. "1250.00". */
  price: string;
  /** Changes when the picture changes; null when there is none. */
  imageVersion: string | null;
  soldToday: number;
  soldAllTime: number;
  /** Stock left, when stock is counted for this product (null: not counted, no limit). */
  stockLeft: number | null;
  lowStock: boolean;
};

export type CounterSale = {
  id: string;
  itemName: string;
  quantity: number;
  total: string;
  soldBy: string | null;
  createdAt: Date;
  undone: boolean;
  canUndo: boolean;
};

export type Counter = {
  currency: string;
  products: CounterProduct[];
  /** Today's sales, newest first. */
  today: CounterSale[];
  todayTotal: string;
  todayItems: number;
};

/** Price including tax, in minor units: unit × quantity plus tax, rounded half up. */
export function saleTotalMinor(unitMinor: bigint, quantity: number, taxBp: number): bigint {
  const net = unitMinor * BigInt(quantity);
  const tax = (net * BigInt(taxBp) + 5000n) / 10000n;
  return net + tax;
}

const saleInput = z.object({
  itemId: z.string().refine(isUuid, "Choose a product"),
  quantity: z.preprocess(
    (v) => (v === "" || v == null ? 1 : Number(v)),
    z
      .number("Enter how many were sold")
      .int("Enter a whole number")
      .min(1, "At least one")
      .max(10000, "That's more than 10,000 at once"),
  ),
});

async function mayUndoAny(tx: Tx, actor: Actor, orgId: string): Promise<boolean> {
  return (await authorize(tx, actor, orgId, "finance.income.delete").catch(() => null)) === "ALL";
}

export async function getCounter(
  db: Db,
  actor: Actor,
  orgId: string,
  today: string,
): Promise<Counter> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "sales.sale.record");
    const currency = await baseCurrency(tx, orgId);
    const undoAny = await mayUndoAny(tx, actor, orgId);
    const rows = await tx
      .select({
        id: items.id,
        name: items.name,
        unit: items.unit,
        unitPriceMinor: items.unitPriceMinor,
        taxRateBp: items.taxRateBp,
        imageVersion: sql<
          string | null
        >`case when "items"."image_png" is null then null else left(md5("items"."image_png"), 10) end`,
        soldToday: sql<number>`(select coalesce(sum(s.quantity), 0)::int from item_sales s where s.item_id = "items"."id" and s.undone_at is null and s.sold_on = ${today})`,
        soldAllTime: sql<number>`(select coalesce(sum(s.quantity), 0)::int from item_sales s where s.item_id = "items"."id" and s.undone_at is null)`,
        trackStock: items.trackStock,
        lowStockAt: items.lowStockAt,
        onHand: sql<number>`(select coalesce(sum(m.quantity), 0)::int from stock_moves m where m.item_id = "items"."id")`,
      })
      .from(items)
      .where(and(eq(items.orgId, orgId), eq(items.kind, "product"), isNull(items.archivedAt)))
      .orderBy(sql`lower(${items.name})`);
    const sales = await tx
      .select({
        id: itemSales.id,
        itemName: items.name,
        quantity: itemSales.quantity,
        totalMinor: itemSales.totalMinor,
        createdBy: itemSales.createdBy,
        soldBy: users.fullName,
        createdAt: itemSales.createdAt,
        undoneAt: itemSales.undoneAt,
      })
      .from(itemSales)
      .innerJoin(items, eq(items.id, itemSales.itemId))
      .leftJoin(users, eq(users.id, itemSales.createdBy))
      .where(and(eq(itemSales.orgId, orgId), eq(itemSales.soldOn, today)))
      .orderBy(desc(itemSales.createdAt))
      .limit(100);
    const live = sales.filter((s) => !s.undoneAt);
    return {
      currency,
      products: rows.map((r) => ({
        id: r.id,
        name: r.name,
        unit: r.unit,
        price: Money.of(
          saleTotalMinor(r.unitPriceMinor, 1, r.taxRateBp),
          currency,
        ).toDecimalString(),
        imageVersion: r.imageVersion,
        soldToday: r.soldToday,
        soldAllTime: r.soldAllTime,
        stockLeft: r.trackStock ? r.onHand : null,
        lowStock: r.trackStock && r.lowStockAt !== null && r.onHand <= r.lowStockAt,
      })),
      today: sales.map((s) => ({
        id: s.id,
        itemName: s.itemName,
        quantity: s.quantity,
        total: Money.of(s.totalMinor, currency).toDecimalString(),
        soldBy: s.soldBy,
        createdAt: s.createdAt,
        undone: s.undoneAt !== null,
        canUndo: !s.undoneAt && (undoAny || s.createdBy === actor.userId),
      })),
      todayTotal: Money.of(
        live.reduce((sum, s) => sum + s.totalMinor, 0n),
        currency,
      ).toDecimalString(),
      todayItems: live.reduce((n, s) => n + s.quantity, 0),
    };
  });
}

/** A money category by name ("Product sales", "Stock purchases"), made the first time it's needed. */
export async function ensureCategory(
  tx: Tx,
  orgId: string,
  kind: "income" | "expense",
  name: string,
): Promise<string> {
  const [found] = await tx
    .select({ id: financeCategories.id })
    .from(financeCategories)
    .where(
      and(
        eq(financeCategories.orgId, orgId),
        eq(financeCategories.kind, kind),
        sql`lower(${financeCategories.name}) = ${name.toLowerCase()}`,
      ),
    );
  if (found) return found.id;
  const [made] = await tx
    .insert(financeCategories)
    .values({ orgId, kind, name })
    .returning({ id: financeCategories.id });
  return made!.id;
}

/** Records "sold N of this product" today, with its income record. */
export async function recordSale(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
  today: string,
): Promise<{ id: string; total: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "sales.sale.record");
    const data = parseInput(saleInput, input);
    // locked, so two tills can't sell the last one twice
    const [item] = await tx
      .select()
      .from(items)
      .where(and(eq(items.id, data.itemId), eq(items.orgId, orgId)))
      .for("update");
    if (!item || item.kind !== "product")
      throw new AppError("NOT_FOUND", "That product isn't on the list.");
    if (item.archivedAt)
      throw new AppError("CONFLICT", "That product is archived. Bring it back to sell it.");
    if (item.trackStock) {
      const left = await onHand(tx, item.id);
      if (left < data.quantity)
        throw new AppError(
          "CONFLICT",
          left <= 0 ? `${item.name} is out of stock.` : `Only ${left} ${item.name} left in stock.`,
        );
    }
    const currency = await baseCurrency(tx, orgId);
    const total = saleTotalMinor(item.unitPriceMinor, data.quantity, item.taxRateBp);

    // the money: an income record (none for free items, since income must be above zero)
    let entryId: string | null = null;
    if (total > 0n) {
      const [entry] = await tx
        .insert(financeEntries)
        .values({
          orgId,
          kind: "income",
          entryDate: today,
          amountMinor: total,
          currency,
          categoryId: await ensureCategory(tx, orgId, "income", "Product sales"),
          description: `Sold ${data.quantity} × ${item.name}`,
          reference: "Sales counter",
          createdBy: actor.userId,
        })
        .returning({ id: financeEntries.id });
      entryId = entry!.id;
    }
    const [sale] = await tx
      .insert(itemSales)
      .values({
        orgId,
        itemId: item.id,
        quantity: data.quantity,
        unitPriceMinor: item.unitPriceMinor,
        totalMinor: total,
        currency,
        soldOn: today,
        financeEntryId: entryId,
        createdBy: actor.userId,
      })
      .returning({ id: itemSales.id });
    if (item.trackStock)
      await tx.insert(stockMoves).values({
        orgId,
        itemId: item.id,
        kind: "sale",
        quantity: -data.quantity,
        movedOn: today,
        saleId: sale!.id,
        createdBy: actor.userId,
      });
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "sales.sale_recorded",
      entityType: "item_sale",
      entityId: sale!.id,
      data: { item: item.name, quantity: data.quantity, totalMinor: total.toString() },
    });
    await emitEvent(tx, orgId, "sale.recorded", {
      id: sale!.id,
      itemId: item.id,
      itemName: item.name,
      quantity: data.quantity,
      total: Money.of(total, currency).toDecimalString(),
      currency,
      soldOn: today,
    });
    return { id: sale!.id, total: Money.of(total, currency).toDecimalString() };
  });
}

/** Undoes a sale (a slip of the finger): it stops counting and its income record goes. */
export async function undoSale(
  db: Db,
  actor: Actor,
  orgId: string,
  saleId: string,
  today: string,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "sales.sale.record");
    const [sale] = isUuid(saleId)
      ? await tx
          .select()
          .from(itemSales)
          .where(and(eq(itemSales.id, saleId), eq(itemSales.orgId, orgId)))
      : [];
    if (!sale || sale.undoneAt) throw new AppError("NOT_FOUND", "That sale isn't there any more.");
    const undoAny = await mayUndoAny(tx, actor, orgId);
    if (!undoAny && (sale.createdBy !== actor.userId || sale.soldOn !== today))
      throw new AppError(
        "FORBIDDEN",
        "You can undo your own sales on the day you made them. Ask a manager for older ones.",
      );
    const now = new Date();
    await tx
      .update(itemSales)
      .set({ undoneAt: now, undoneBy: actor.userId })
      .where(eq(itemSales.id, sale.id));
    // stock taken out by this sale goes back
    const [taken] = await tx
      .select({ quantity: stockMoves.quantity })
      .from(stockMoves)
      .where(and(eq(stockMoves.saleId, sale.id), eq(stockMoves.kind, "sale")));
    if (taken)
      await tx.insert(stockMoves).values({
        orgId,
        itemId: sale.itemId,
        kind: "undo",
        quantity: -taken.quantity,
        movedOn: today,
        saleId: sale.id,
        createdBy: actor.userId,
      });
    if (sale.financeEntryId)
      await tx
        .update(financeEntries)
        .set({ deletedAt: now, deletedBy: actor.userId, updatedAt: now })
        .where(eq(financeEntries.id, sale.financeEntryId));
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "sales.sale_undone",
      entityType: "item_sale",
      entityId: sale.id,
      data: { quantity: sale.quantity },
    });
  });
}
