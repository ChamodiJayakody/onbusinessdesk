import {
  auditEvents,
  contacts,
  invoicePayments,
  invoices,
  organizations,
  withTenant,
  type Db,
  type Tx,
} from "@obd/db";
import {
  Money,
  MoneyError,
  PAYMENT_METHODS,
  statusAfterPayments,
  type InvoiceStatus,
  type PaymentMethod,
} from "@obd/domain";
import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { authorize } from "./authorization";
import { AppError } from "./errors";
import { emitEvent } from "./webhooks";
import { isUuid, optionalText, parseInput } from "./input";
import type { Actor } from "./organizations";

/**
 * Payments received against issued invoices (Blueprint FIN-03).
 *  - finance.payment.post records one. The invoice becomes partly paid or paid.
 *  - finance.payment.reverse undoes one (a bounced cheque, a typo). Nothing is ever deleted.
 * Both lock the invoice row first, so two people recording at the same moment can't
 * together pay more than the invoice total.
 */

export { PAYMENT_METHOD_LABELS, PAYMENT_METHODS, type PaymentMethod } from "@obd/domain";

const NOT_FOUND = (what: string) => new AppError("NOT_FOUND", `${what} not found.`);
const decimal = (minor: bigint, currency: string) => Money.of(minor, currency).toDecimalString();

export const paymentInput = z.object({
  paymentDate: z.iso.date("Enter a valid payment date"),
  amount: z.string().trim().min(1, "Enter the amount received"),
  method: z.enum(PAYMENT_METHODS, "Choose how it was paid"),
  reference: optionalText(60),
});

function parsePositive(amount: string, currency: string): Money {
  try {
    const m = Money.parse(amount.replace(/,/g, ""), currency);
    if (m.isNegative() || m.isZero()) throw new MoneyError("not positive");
    return m;
  } catch (e) {
    if (e instanceof MoneyError) {
      throw new AppError(
        "VALIDATION",
        "Enter an amount greater than zero, with at most 2 decimals.",
      );
    }
    throw e;
  }
}

/** Locks the invoice row for the rest of the transaction. */
async function lockInvoice(tx: Tx, orgId: string, invoiceId: string) {
  const [invoice] = isUuid(invoiceId)
    ? await tx
        .select()
        .from(invoices)
        .where(and(eq(invoices.id, invoiceId), eq(invoices.orgId, orgId)))
        .for("update")
    : [];
  if (!invoice) throw NOT_FOUND("Invoice");
  return invoice;
}

export async function recordPayment(
  db: Db,
  actor: Actor,
  orgId: string,
  invoiceId: string,
  input: unknown,
): Promise<{ status: InvoiceStatus; balance: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { id: _id, ...result } = await insertPayment(tx, actor, orgId, invoiceId, input);
    return result;
  });
}

/** recordPayment inside a transaction that's already open (bank import uses it). */
export async function insertPayment(
  tx: Tx,
  actor: Actor,
  orgId: string,
  invoiceId: string,
  input: unknown,
): Promise<{ id: string; status: InvoiceStatus; balance: string }> {
  {
    await authorize(tx, actor, orgId, "finance.payment.post");
    const invoice = await lockInvoice(tx, orgId, invoiceId);
    const data = parseInput(paymentInput, input);
    const c = invoice.currency;

    if (invoice.status === "draft")
      throw new AppError("CONFLICT", "Issue the invoice before recording a payment.");
    if (invoice.status === "void") throw new AppError("CONFLICT", "This invoice is void.");
    if (invoice.status === "paid")
      throw new AppError("CONFLICT", "This invoice is already fully paid.");

    const amount = parsePositive(data.amount, c);
    const owed = invoice.totalMinor - invoice.paidMinor;
    if (amount.minor > owed) {
      throw new AppError("VALIDATION", `That's more than the ${c} ${decimal(owed, c)} still owed.`);
    }
    if (invoice.issueDate && data.paymentDate < invoice.issueDate) {
      throw new AppError("VALIDATION", "The payment date can't be before the invoice was issued.");
    }

    const [payment] = await tx
      .insert(invoicePayments)
      .values({
        orgId,
        invoiceId,
        paymentDate: data.paymentDate,
        amountMinor: amount.minor,
        currency: c,
        method: data.method,
        reference: data.reference,
        recordedBy: actor.userId,
      })
      .returning({ id: invoicePayments.id });
    const paid = invoice.paidMinor + amount.minor;
    const status = statusAfterPayments(invoice.totalMinor, paid);
    await tx
      .update(invoices)
      .set({ paidMinor: paid, status, updatedAt: new Date() })
      .where(eq(invoices.id, invoiceId));
    await audit(tx, actor, orgId, "finance.payment_recorded", payment!.id, {
      invoice: invoice.number,
      amount: amount.toDecimalString(),
      currency: c,
      method: data.method,
      status: { from: invoice.status, to: status },
    });
    await emitEvent(tx, orgId, "payment.recorded", {
      id: payment!.id,
      invoiceId,
      invoiceNumber: invoice.number,
      amount: amount.toDecimalString(),
      currency: c,
      method: data.method,
      paymentDate: data.paymentDate,
      invoiceStatus: status,
      balance: decimal(invoice.totalMinor - paid, c),
    });
    return { id: payment!.id, status, balance: decimal(invoice.totalMinor - paid, c) };
  }
}

/** Undoes a payment. It stays in the list, marked reversed with the reason. */
export async function reversePayment(
  db: Db,
  actor: Actor,
  orgId: string,
  paymentId: string,
  input: unknown,
): Promise<{ status: InvoiceStatus }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "finance.payment.reverse");
    const { reason } = parseInput(
      z.object({
        reason: z
          .string()
          .trim()
          .min(3, "Say why the payment is reversed")
          .max(300, "Keep the reason short"),
      }),
      input,
    );
    const [found] = isUuid(paymentId)
      ? await tx
          .select({ invoiceId: invoicePayments.invoiceId })
          .from(invoicePayments)
          .where(and(eq(invoicePayments.id, paymentId), eq(invoicePayments.orgId, orgId)))
      : [];
    if (!found) throw NOT_FOUND("Payment");

    // Lock the invoice first (same order as recordPayment), then re-read the payment.
    const invoice = await lockInvoice(tx, orgId, found.invoiceId);
    const [payment] = await tx
      .select()
      .from(invoicePayments)
      .where(eq(invoicePayments.id, paymentId));
    if (payment!.reversedAt)
      throw new AppError("CONFLICT", "This payment has already been reversed.");

    await tx
      .update(invoicePayments)
      .set({ reversedAt: new Date(), reversedBy: actor.userId, reverseReason: reason })
      .where(eq(invoicePayments.id, paymentId));
    const paid = invoice.paidMinor - payment!.amountMinor;
    const status = statusAfterPayments(invoice.totalMinor, paid);
    await tx
      .update(invoices)
      .set({ paidMinor: paid, status, updatedAt: new Date() })
      .where(eq(invoices.id, invoice.id));
    await audit(tx, actor, orgId, "finance.payment_reversed", paymentId, {
      invoice: invoice.number,
      amount: decimal(payment!.amountMinor, payment!.currency),
      reason,
      status: { from: invoice.status, to: status },
    });
    return { status };
  });
}

// ---------- read ----------

export type PaymentRow = {
  id: string;
  paymentDate: string;
  amount: string;
  currency: string;
  method: PaymentMethod;
  reference: string | null;
  invoiceId: string;
  invoiceNumber: string | null;
  contactId: string;
  contactName: string;
  /** The colour of the invoice's project, if it has one. */
  projectColor: string | null;
  reversed: boolean;
  reverseReason: string | null;
};

const paymentColumns = {
  id: invoicePayments.id,
  paymentDate: invoicePayments.paymentDate,
  amountMinor: invoicePayments.amountMinor,
  currency: invoicePayments.currency,
  method: invoicePayments.method,
  reference: invoicePayments.reference,
  invoiceId: invoicePayments.invoiceId,
  invoiceNumber: invoices.number,
  contactId: contacts.id,
  contactName: contacts.name,
  projectColor: sql<
    string | null
  >`(select p.color from projects p where p.id = "invoices"."project_id")`,
  reversedAt: invoicePayments.reversedAt,
  reverseReason: invoicePayments.reverseReason,
};

type RawPayment = {
  amountMinor: bigint;
  reversedAt: Date | null;
  currency: string;
  method: string;
};
const toRow = <T extends RawPayment>({ amountMinor, reversedAt, method, ...r }: T) => ({
  ...r,
  method: method as PaymentMethod,
  amount: decimal(amountMinor, r.currency),
  reversed: reversedAt !== null,
});

/** Payments on one invoice, oldest first. Used by the invoice page (the caller has checked access). */
export async function paymentsOfInvoice(
  tx: Tx,
  orgId: string,
  invoiceId: string,
): Promise<PaymentRow[]> {
  const rows = await tx
    .select(paymentColumns)
    .from(invoicePayments)
    .innerJoin(invoices, eq(invoices.id, invoicePayments.invoiceId))
    .innerJoin(contacts, eq(contacts.id, invoices.contactId))
    .where(and(eq(invoicePayments.orgId, orgId), eq(invoicePayments.invoiceId, invoiceId)))
    .orderBy(invoicePayments.paymentDate, invoicePayments.createdAt);
  return rows.map(toRow);
}

export type PaymentList = {
  payments: PaymentRow[];
  total: string;
  currency: string;
  canReverse: boolean;
};

/** Payments received in a date range, newest first. The total leaves out reversed payments. */
export async function listPayments(
  db: Db,
  actor: Actor,
  orgId: string,
  filters: unknown = {},
): Promise<PaymentList> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "finance.payment.read");
    const f = parseInput(
      z.object({ from: z.iso.date().optional(), to: z.iso.date().optional() }),
      filters,
    );
    const [org] = await tx
      .select({ currency: organizations.baseCurrency })
      .from(organizations)
      .where(eq(organizations.id, orgId));
    const currency = org?.currency ?? "LKR";
    const where = [eq(invoicePayments.orgId, orgId)];
    if (f.from) where.push(gte(invoicePayments.paymentDate, f.from));
    if (f.to) where.push(lte(invoicePayments.paymentDate, f.to));
    const rows = (
      await tx
        .select(paymentColumns)
        .from(invoicePayments)
        .innerJoin(invoices, eq(invoices.id, invoicePayments.invoiceId))
        .innerJoin(contacts, eq(contacts.id, invoices.contactId))
        .where(and(...where))
        .orderBy(desc(invoicePayments.paymentDate), desc(invoicePayments.createdAt))
    ).map(toRow);
    let total = Money.zero(currency);
    for (const p of rows) {
      if (!p.reversed && p.currency === currency)
        total = total.plus(Money.parse(p.amount, currency));
    }
    const canReverse = await authorize(tx, actor, orgId, "finance.payment.reverse").then(
      () => true,
      () => false,
    );
    return { payments: rows, total: total.toDecimalString(), currency, canReverse };
  });
}

async function audit(
  tx: Tx,
  actor: Actor,
  orgId: string,
  action: string,
  paymentId: string,
  data: Record<string, unknown>,
) {
  await tx.insert(auditEvents).values({
    orgId,
    actorType: "user",
    actorUserId: actor.userId,
    action,
    entityType: "invoice_payment",
    entityId: paymentId,
    data,
  });
}
