import {
  auditEvents,
  contacts,
  counterReceipts,
  financeCategories,
  financeEntries,
  items,
  itemSales,
  organizations,
  stockMoves,
  users,
  withTenant,
  type Db,
  type Tx,
} from "@obd/db";
import { Money, parseUnitPrice } from "@obd/domain";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { authorize } from "./authorization";
import { onHand } from "./inventory";
import { AppError } from "./errors";
import { emitEvent } from "./webhooks";
import { isUuid, optionalText, optionalUuid, parseInput } from "./input";
import { baseCurrency } from "./invoices";
import type { Actor } from "./organizations";

/**
 * The sales counter (a till) for businesses that sell products. The cashier puts products in a
 * basket, can take off a discount, picks how the customer paid (and, for cash, what they handed
 * over), and completes the sale. Each sale is a numbered receipt (R-000001…) with one line per
 * product, one income record for the money, and a stock movement per counted product. A sale can
 * be undone the same day by whoever made it, or at any time by someone who may delete money
 * records.
 */

export const TILL_METHODS = ["cash", "card", "bank_transfer", "online", "other"] as const;
export type TillMethod = (typeof TILL_METHODS)[number];
export const TILL_METHOD_LABELS: Record<TillMethod, string> = {
  cash: "Cash",
  card: "Card",
  bank_transfer: "Bank transfer",
  online: "Online / QR",
  other: "Other",
};

export type CounterProduct = {
  id: string;
  name: string;
  unit: string | null;
  /** Price per item including tax, e.g. "1250.00". */
  price: string;
  /** For exact basket totals in the browser: the price before tax in cents, and the tax rate. */
  unitMinor: string;
  taxBp: number;
  /** Changes when the picture changes; null when there is none. */
  imageVersion: string | null;
  soldToday: number;
  soldAllTime: number;
  /** Stock left, when stock is counted for this product (null: not counted, no limit). */
  stockLeft: number | null;
  lowStock: boolean;
};

export type CounterReceiptRow = {
  id: string;
  number: string;
  /** "2 × Tea, 1 × Coconut oil" */
  summary: string;
  items: number;
  total: string;
  method: TillMethod;
  customer: string | null;
  soldBy: string | null;
  createdAt: Date;
  undone: boolean;
  canUndo: boolean;
};

export type Counter = {
  currency: string;
  products: CounterProduct[];
  /** Today's sales, newest first. */
  today: CounterReceiptRow[];
  todayTotal: string;
  todayItems: number;
  /** Clients the sale can be put against (empty when the person can't see clients). */
  customers: { id: string; name: string }[];
};

export type Receipt = {
  id: string;
  number: string;
  business: {
    name: string;
    address: string | null;
    phone: string | null;
    tin: string | null;
    logo: string | null;
  };
  lines: { name: string; quantity: number; unitPrice: string; total: string }[];
  subtotal: string;
  discount: string;
  total: string;
  method: TillMethod;
  tendered: string | null;
  change: string | null;
  currency: string;
  customer: string | null;
  soldBy: string | null;
  note: string | null;
  createdAt: Date;
  undone: boolean;
};

export const receiptNumber = (seq: number) => `R-${String(seq).padStart(6, "0")}`;

/** Price including tax, in minor units: unit × quantity plus tax, rounded half up. */
export function saleTotalMinor(unitMinor: bigint, quantity: number, taxBp: number): bigint {
  const net = unitMinor * BigInt(quantity);
  const tax = (net * BigInt(taxBp) + 5000n) / 10000n;
  return net + tax;
}

/**
 * A discount typed at the till: an amount ("500", "150.50") or a percentage ("10%"), worked out
 * on the subtotal. Rounded half up to the cent; never more than the subtotal.
 */
export function discountMinor(raw: string, subtotalMinor: bigint): bigint {
  const text = raw.trim().replace(/,/g, "");
  if (!text) return 0n;
  let minor: bigint;
  if (text.endsWith("%")) {
    const pct = text.slice(0, -1).trim();
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(pct))
      throw new AppError("VALIDATION", "Enter the discount as a number, e.g. 10% or 500.");
    const [whole, frac = ""] = pct.split(".");
    const bp = BigInt(whole!) * 100n + BigInt((frac + "00").slice(0, 2)); // 12.5% → 1250
    if (bp > 10000n) throw new AppError("VALIDATION", "A discount can't be more than 100%.");
    minor = (subtotalMinor * bp + 5000n) / 10000n;
  } else {
    try {
      minor = parseUnitPrice(text);
    } catch {
      throw new AppError("VALIDATION", "Enter the discount as a number, e.g. 10% or 500.");
    }
  }
  if (minor > subtotalMinor)
    throw new AppError("VALIDATION", "The discount can't be more than the sale.");
  return minor;
}

const quantity = z.preprocess(
  (v) => (v === "" || v == null ? 1 : Number(v)),
  z
    .number("Enter how many were sold")
    .int("Enter a whole number")
    .min(1, "At least one")
    .max(10000, "That's more than 10,000 at once"),
);

const receiptInput = z.object({
  lines: z
    .array(z.object({ itemId: z.string().refine(isUuid, "Choose a product"), quantity }))
    .min(1, "Add at least one product")
    .max(100, "A sale can have at most 100 lines"),
  discount: z.preprocess((v) => (v == null ? "" : String(v)), z.string().max(20)),
  paymentMethod: z.preprocess(
    (v) => (v === "" || v == null ? "cash" : v),
    z.enum(TILL_METHODS, "Choose how the customer paid"),
  ),
  contactId: optionalUuid,
  tendered: z.preprocess((v) => (v == null ? "" : String(v).trim()), z.string().max(20)),
  note: optionalText(300),
});

async function mayUndoAny(tx: Tx, actor: Actor, orgId: string): Promise<boolean> {
  return (await authorize(tx, actor, orgId, "finance.income.delete").catch(() => null)) === "ALL";
}

async function maySeeClients(tx: Tx, actor: Actor, orgId: string): Promise<boolean> {
  return (await authorize(tx, actor, orgId, "crm.contact.read").catch(() => null)) === "ALL";
}

const money = (minor: bigint, currency: string) => Money.of(minor, currency).toDecimalString();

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
    const receipts = await tx
      .select({
        id: counterReceipts.id,
        seq: counterReceipts.seq,
        totalMinor: counterReceipts.totalMinor,
        method: counterReceipts.paymentMethod,
        customer: contacts.name,
        createdBy: counterReceipts.createdBy,
        soldBy: users.fullName,
        createdAt: counterReceipts.createdAt,
        undoneAt: counterReceipts.undoneAt,
        summary: sql<string>`(select string_agg(s.quantity || ' × ' || i.name, ', ' order by s.line) from item_sales s join items i on i.id = s.item_id where s.receipt_id = "counter_receipts"."id")`,
        items: sql<number>`(select coalesce(sum(s.quantity), 0)::int from item_sales s where s.receipt_id = "counter_receipts"."id")`,
      })
      .from(counterReceipts)
      .leftJoin(contacts, eq(contacts.id, counterReceipts.contactId))
      .leftJoin(users, eq(users.id, counterReceipts.createdBy))
      .where(and(eq(counterReceipts.orgId, orgId), eq(counterReceipts.soldOn, today)))
      .orderBy(desc(counterReceipts.seq))
      .limit(100);
    const live = receipts.filter((r) => !r.undoneAt);
    const customers = (await maySeeClients(tx, actor, orgId))
      ? await tx
          .select({ id: contacts.id, name: contacts.name })
          .from(contacts)
          .where(and(eq(contacts.orgId, orgId), eq(contacts.kind, "client")))
          .orderBy(sql`lower(${contacts.name})`)
          .limit(500)
      : [];
    return {
      currency,
      products: rows.map((r) => ({
        id: r.id,
        name: r.name,
        unit: r.unit,
        price: money(saleTotalMinor(r.unitPriceMinor, 1, r.taxRateBp), currency),
        unitMinor: r.unitPriceMinor.toString(),
        taxBp: r.taxRateBp,
        imageVersion: r.imageVersion,
        soldToday: r.soldToday,
        soldAllTime: r.soldAllTime,
        stockLeft: r.trackStock ? r.onHand : null,
        lowStock: r.trackStock && r.lowStockAt !== null && r.onHand <= r.lowStockAt,
      })),
      today: receipts.map((r) => ({
        id: r.id,
        number: receiptNumber(r.seq),
        summary: r.summary ?? "",
        items: r.items,
        total: money(r.totalMinor, currency),
        method: r.method as TillMethod,
        customer: r.customer,
        soldBy: r.soldBy,
        createdAt: r.createdAt,
        undone: r.undoneAt !== null,
        canUndo: !r.undoneAt && (undoAny || r.createdBy === actor.userId),
      })),
      todayTotal: money(
        live.reduce((sum, r) => sum + r.totalMinor, 0n),
        currency,
      ),
      todayItems: live.reduce((n, r) => n + r.items, 0),
      customers,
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

/**
 * Completes a sale: the basket's lines, a discount, how it was paid. Returns the receipt with
 * its number and, for cash, the change to give.
 */
export async function recordReceipt(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
  today: string,
): Promise<{ id: string; number: string; total: string; change: string | null }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "sales.sale.record");
    const data = parseInput(receiptInput, input);

    // the same product twice in the basket counts as one line
    const wanted = new Map<string, number>();
    for (const l of data.lines) wanted.set(l.itemId, (wanted.get(l.itemId) ?? 0) + l.quantity);
    // locked in a fixed order, so two tills can't sell the last one twice (or deadlock)
    const ids = [...wanted.keys()].sort();
    const found = await tx
      .select()
      .from(items)
      .where(and(eq(items.orgId, orgId), inArray(items.id, ids)))
      .orderBy(asc(items.id))
      .for("update");
    const byId = new Map(found.map((i) => [i.id, i]));
    const lines: { item: (typeof found)[number]; quantity: number; totalMinor: bigint }[] = [];
    for (const l of data.lines) {
      if (lines.some((x) => x.item.id === l.itemId)) continue;
      const item = byId.get(l.itemId);
      if (!item || item.kind !== "product")
        throw new AppError("NOT_FOUND", "A product in the basket isn't on the list any more.");
      if (item.archivedAt)
        throw new AppError("CONFLICT", `${item.name} is archived. Bring it back to sell it.`);
      const qty = wanted.get(item.id)!;
      // only what is in the stock list can be sold: its count keeps the shop's numbers right
      if (!item.trackStock)
        throw new AppError(
          "CONFLICT",
          `${item.name} isn't in Inventory yet. Turn on stock counting for it and add its stock first.`,
        );
      {
        const left = await onHand(tx, item.id);
        if (left < qty)
          throw new AppError(
            "CONFLICT",
            left <= 0
              ? `${item.name} is out of stock.`
              : `Only ${left} ${item.name} left in stock.`,
          );
      }
      lines.push({
        item,
        quantity: qty,
        totalMinor: saleTotalMinor(item.unitPriceMinor, qty, item.taxRateBp),
      });
    }

    const currency = await baseCurrency(tx, orgId);
    const subtotal = lines.reduce((s, l) => s + l.totalMinor, 0n);
    const discount = discountMinor(data.discount, subtotal);
    const total = subtotal - discount;
    let tendered: bigint | null = null;
    if (data.tendered) {
      if (data.paymentMethod !== "cash")
        throw new AppError("VALIDATION", "Cash received is only for cash sales.");
      try {
        tendered = parseUnitPrice(data.tendered.replace(/,/g, ""));
      } catch {
        throw new AppError("VALIDATION", "Enter the cash received as a number, e.g. 5000.");
      }
      if (tendered < total)
        throw new AppError("VALIDATION", "The cash received is less than the total.");
    }

    let contactId: string | null = null;
    if (data.contactId) {
      const [c] = await tx
        .select({ id: contacts.id })
        .from(contacts)
        .where(and(eq(contacts.id, data.contactId), eq(contacts.orgId, orgId)));
      if (!c) throw new AppError("NOT_FOUND", "That customer isn't on your client list.");
      contactId = c.id;
    }

    // numbers run R-000001, R-000002… per business, without gaps or repeats
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${orgId} || ':receipt', 0))`,
    );
    const [last] = await tx
      .select({ seq: sql<number>`coalesce(max(${counterReceipts.seq}), 0)::int` })
      .from(counterReceipts)
      .where(eq(counterReceipts.orgId, orgId));
    const seq = (last?.seq ?? 0) + 1;
    const number = receiptNumber(seq);

    const summary = lines.map((l) => `${l.quantity} × ${l.item.name}`).join(", ");
    const description = `Sold ${summary}`;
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
          contactId,
          description: description.length > 200 ? `${description.slice(0, 197)}…` : description,
          reference: `Sales counter ${number}`,
          createdBy: actor.userId,
        })
        .returning({ id: financeEntries.id });
      entryId = entry!.id;
    }
    const [receipt] = await tx
      .insert(counterReceipts)
      .values({
        orgId,
        seq,
        contactId,
        paymentMethod: data.paymentMethod,
        subtotalMinor: subtotal,
        discountMinor: discount,
        totalMinor: total,
        tenderedMinor: tendered,
        currency,
        soldOn: today,
        note: data.note,
        financeEntryId: entryId,
        createdBy: actor.userId,
      })
      .returning({ id: counterReceipts.id });
    for (const [i, l] of lines.entries()) {
      const [sale] = await tx
        .insert(itemSales)
        .values({
          orgId,
          receiptId: receipt!.id,
          line: i + 1,
          itemId: l.item.id,
          quantity: l.quantity,
          unitPriceMinor: l.item.unitPriceMinor,
          totalMinor: l.totalMinor,
          currency,
          soldOn: today,
          createdBy: actor.userId,
        })
        .returning({ id: itemSales.id });
      if (l.item.trackStock)
        await tx.insert(stockMoves).values({
          orgId,
          itemId: l.item.id,
          kind: "sale",
          quantity: -l.quantity,
          movedOn: today,
          saleId: sale!.id,
          note: number,
          createdBy: actor.userId,
        });
    }
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "sales.sale_recorded",
      entityType: "counter_receipt",
      entityId: receipt!.id,
      data: {
        number,
        lines: lines.map((l) => ({ item: l.item.name, quantity: l.quantity })),
        discountMinor: discount.toString(),
        totalMinor: total.toString(),
        method: data.paymentMethod,
      },
    });
    await emitEvent(tx, orgId, "sale.recorded", {
      id: receipt!.id,
      number,
      lines: lines.map((l) => ({
        itemId: l.item.id,
        itemName: l.item.name,
        quantity: l.quantity,
        total: money(l.totalMinor, currency),
      })),
      discount: money(discount, currency),
      total: money(total, currency),
      paymentMethod: data.paymentMethod,
      currency,
      soldOn: today,
    });
    return {
      id: receipt!.id,
      number,
      total: money(total, currency),
      change: tendered === null ? null : money(tendered - total, currency),
    };
  });
}

/** One product, paid in cash: the quick sale (and the shape older callers use). */
export async function recordSale(
  db: Db,
  actor: Actor,
  orgId: string,
  input: { itemId: string; quantity?: string | number },
  today: string,
): Promise<{ id: string; total: string }> {
  const r = await recordReceipt(
    db,
    actor,
    orgId,
    { lines: [{ itemId: input.itemId, quantity: input.quantity }], paymentMethod: "cash" },
    today,
  );
  return { id: r.id, total: r.total };
}

/** Undoes a sale (a slip of the finger): every line stops counting, the stock and the money go back. */
export async function undoReceipt(
  db: Db,
  actor: Actor,
  orgId: string,
  receiptId: string,
  today: string,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "sales.sale.record");
    const [receipt] = isUuid(receiptId)
      ? await tx
          .select()
          .from(counterReceipts)
          .where(and(eq(counterReceipts.id, receiptId), eq(counterReceipts.orgId, orgId)))
          .for("update")
      : [];
    if (!receipt || receipt.undoneAt)
      throw new AppError("NOT_FOUND", "That sale isn't there any more.");
    const undoAny = await mayUndoAny(tx, actor, orgId);
    if (!undoAny && (receipt.createdBy !== actor.userId || receipt.soldOn !== today))
      throw new AppError(
        "FORBIDDEN",
        "You can undo your own sales on the day you made them. Ask a manager for older ones.",
      );
    const now = new Date();
    await tx
      .update(counterReceipts)
      .set({ undoneAt: now, undoneBy: actor.userId })
      .where(eq(counterReceipts.id, receipt.id));
    const lines = await tx
      .update(itemSales)
      .set({ undoneAt: now, undoneBy: actor.userId })
      .where(and(eq(itemSales.receiptId, receipt.id), isNull(itemSales.undoneAt)))
      .returning({ id: itemSales.id, itemId: itemSales.itemId, entryId: itemSales.financeEntryId });
    // stock taken out by this sale goes back
    if (lines.length) {
      const taken = await tx
        .select({
          itemId: stockMoves.itemId,
          quantity: stockMoves.quantity,
          saleId: stockMoves.saleId,
        })
        .from(stockMoves)
        .where(
          and(
            inArray(
              stockMoves.saleId,
              lines.map((l) => l.id),
            ),
            eq(stockMoves.kind, "sale"),
          ),
        );
      for (const t of taken)
        await tx.insert(stockMoves).values({
          orgId,
          itemId: t.itemId,
          kind: "undo",
          quantity: -t.quantity,
          movedOn: today,
          saleId: t.saleId,
          note: receiptNumber(receipt.seq),
          createdBy: actor.userId,
        });
    }
    // the money: the receipt's income record (and, for sales made before baskets, the line's)
    const entryIds = [receipt.financeEntryId, ...lines.map((l) => l.entryId)].filter(
      (x): x is string => Boolean(x),
    );
    if (entryIds.length)
      await tx
        .update(financeEntries)
        .set({ deletedAt: now, deletedBy: actor.userId, updatedAt: now })
        .where(inArray(financeEntries.id, entryIds));
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "sales.sale_undone",
      entityType: "counter_receipt",
      entityId: receipt.id,
      data: { number: receiptNumber(receipt.seq) },
    });
  });
}

/** Kept for older callers: a sale is undone by its receipt. */
export const undoSale = undoReceipt;

/** A receipt to show or print. */
export async function getReceipt(
  db: Db,
  actor: Actor,
  orgId: string,
  receiptId: string,
): Promise<Receipt> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "sales.sale.record");
    const [r] = isUuid(receiptId)
      ? await tx
          .select({
            receipt: counterReceipts,
            customer: contacts.name,
            soldBy: users.fullName,
            soldByEmail: users.email,
          })
          .from(counterReceipts)
          .leftJoin(contacts, eq(contacts.id, counterReceipts.contactId))
          .leftJoin(users, eq(users.id, counterReceipts.createdBy))
          .where(and(eq(counterReceipts.id, receiptId), eq(counterReceipts.orgId, orgId)))
      : [];
    if (!r) throw new AppError("NOT_FOUND", "That receipt isn't there.");
    const lines = await tx
      .select({
        name: items.name,
        quantity: itemSales.quantity,
        unitPriceMinor: itemSales.unitPriceMinor,
        totalMinor: itemSales.totalMinor,
      })
      .from(itemSales)
      .innerJoin(items, eq(items.id, itemSales.itemId))
      .where(eq(itemSales.receiptId, receiptId))
      .orderBy(asc(itemSales.line));
    const [org] = await tx
      .select({
        name: organizations.name,
        address: organizations.address,
        phone: organizations.phone,
        tin: organizations.tin,
        vat: organizations.vatRegistered,
        logo: organizations.logoPng,
      })
      .from(organizations)
      .where(eq(organizations.id, orgId));
    const c = r.receipt.currency;
    return {
      id: r.receipt.id,
      number: receiptNumber(r.receipt.seq),
      business: {
        name: org?.name ?? "",
        address: org?.address ?? null,
        phone: org?.phone ?? null,
        tin: org?.vat ? (org.tin ?? null) : null,
        logo: org?.logo ?? null,
      },
      // each line's price is shown per item, tax included, as it was charged
      lines: lines.map((l) => ({
        name: l.name,
        quantity: l.quantity,
        unitPrice: money(l.totalMinor / BigInt(l.quantity), c),
        total: money(l.totalMinor, c),
      })),
      subtotal: money(r.receipt.subtotalMinor, c),
      discount: money(r.receipt.discountMinor, c),
      total: money(r.receipt.totalMinor, c),
      method: r.receipt.paymentMethod as TillMethod,
      tendered: r.receipt.tenderedMinor === null ? null : money(r.receipt.tenderedMinor, c),
      change:
        r.receipt.tenderedMinor === null
          ? null
          : money(r.receipt.tenderedMinor - r.receipt.totalMinor, c),
      currency: c,
      customer: r.customer,
      soldBy: r.soldBy ?? r.soldByEmail,
      note: r.receipt.note,
      createdAt: r.receipt.createdAt,
      undone: r.receipt.undoneAt !== null,
    };
  });
}
