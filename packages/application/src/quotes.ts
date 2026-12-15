import {
  auditEvents,
  contacts,
  invoiceLines,
  invoices,
  organizations,
  projects,
  quoteCounters,
  quoteLines,
  quotes,
  withTenant,
  type Db,
  type Tx,
} from "@obd/db";
import {
  formatQuantity,
  formatTaxRate,
  invoiceTotals,
  isQuoteExpired,
  quoteNumber,
  type PermissionKey,
  type QuoteStatus,
} from "@obd/domain";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { authorize } from "./authorization";
import { AppError } from "./errors";
import { isUuid, optionalText, optionalUuid, parseInput } from "./input";
import {
  baseCurrency,
  checkLinks,
  covers,
  decimal,
  lineInput,
  myProjectIds,
  ownItems,
  priceLines,
  scopeOf,
} from "./invoices";
import type { Actor } from "./organizations";

/**
 * Quotes (estimates): what a business offers a client before the work.
 *  - Same people as invoices: finance.invoice.create writes drafts (a Project Manager only on
 *    their projects), finance.invoice.issue sends them (gives the number QUO-0001 and locks it).
 *  - The client's answer is recorded as accepted or declined. An accepted (or sent) quote becomes
 *    a draft invoice with the same client, project and lines, in one click.
 *  - "Expired" isn't stored: a sent quote past its valid-until date shows as expired.
 */

export type { QuoteStatus } from "@obd/domain";

const FORBIDDEN = () => new AppError("FORBIDDEN", "You don't have permission to do that.");
const NOT_FOUND = () => new AppError("NOT_FOUND", "Quote not found.");

export const quoteInput = z.object({
  contactId: z.uuid("Choose a client"),
  projectId: optionalUuid,
  validUntil: z.iso.date("Enter a valid 'valid until' date"),
  notes: optionalText(1000),
  lines: z
    .array(lineInput)
    .min(1, "Add at least one line")
    .max(100, "A quote can have at most 100 lines"),
});

async function audit(
  tx: Tx,
  actor: Actor,
  orgId: string,
  action: string,
  quoteId: string,
  data: Record<string, unknown>,
) {
  await tx.insert(auditEvents).values({
    orgId,
    actorType: "user",
    actorUserId: actor.userId,
    action,
    entityType: "quote",
    entityId: quoteId,
    data,
  });
}

/** A quote the person may see (same reach as invoices), or "not found". */
async function loadQuote(tx: Tx, actor: Actor, orgId: string, quoteId: string) {
  const readScope = await authorize(tx, actor, orgId, "finance.invoice.read");
  const [quote] = isUuid(quoteId)
    ? await tx
        .select()
        .from(quotes)
        .where(and(eq(quotes.id, quoteId), eq(quotes.orgId, orgId)))
        .limit(1)
    : [];
  if (!quote) throw NOT_FOUND();
  const mine = readScope === "ALL" ? [] : await myProjectIds(tx, orgId, actor.userId);
  if (!covers(readScope, quote.projectId, mine)) throw NOT_FOUND();
  return { quote, mine };
}

async function mayOn(
  tx: Tx,
  actor: Actor,
  orgId: string,
  permission: PermissionKey,
  projectId: string | null,
  mine: string[],
) {
  const scope = await scopeOf(tx, actor, orgId, permission);
  const list = scope === "ALL" || mine.length ? mine : await myProjectIds(tx, orgId, actor.userId);
  return covers(scope, projectId, list);
}

async function loadDraftForChange(tx: Tx, actor: Actor, orgId: string, quoteId: string) {
  const { quote, mine } = await loadQuote(tx, actor, orgId, quoteId);
  if (!(await mayOn(tx, actor, orgId, "finance.invoice.create", quote.projectId, mine)))
    throw FORBIDDEN();
  if (quote.status !== "draft") {
    throw new AppError("CONFLICT", "This quote has been sent, so it can't be changed.");
  }
  return quote;
}

async function writeLines(
  tx: Tx,
  orgId: string,
  quoteId: string,
  lines: ReturnType<typeof priceLines>,
) {
  const clean = await ownItems(tx, orgId, lines);
  await tx
    .insert(quoteLines)
    .values(clean.map(({ amounts: _a, ...l }) => ({ orgId, quoteId, ...l })));
}

// ---------- drafts ----------

export async function createQuote(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
): Promise<{ id: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, (tx) =>
    insertQuote(tx, actor, orgId, input),
  );
}

/** createQuote inside a transaction that's already open (the sales pipeline uses it). */
export async function insertQuote(
  tx: Tx,
  actor: Actor,
  orgId: string,
  input: unknown,
): Promise<{ id: string }> {
  {
    const scope = await authorize(tx, actor, orgId, "finance.invoice.create");
    const data = parseInput(quoteInput, input);
    const lines = priceLines(data.lines);
    await checkLinks(tx, actor, orgId, scope, data);
    const currency = await baseCurrency(tx, orgId);
    const totals = invoiceTotals(lines.map((l) => l.amounts));
    const [row] = await tx
      .insert(quotes)
      .values({
        orgId,
        contactId: data.contactId,
        projectId: data.projectId,
        validUntil: data.validUntil,
        notes: data.notes,
        currency,
        subtotalMinor: totals.subtotal,
        taxMinor: totals.tax,
        totalMinor: totals.total,
        createdBy: actor.userId,
      })
      .returning({ id: quotes.id });
    await writeLines(tx, orgId, row!.id, lines);
    await audit(tx, actor, orgId, "finance.quote_created", row!.id, {
      total: decimal(totals.total, currency),
      currency,
      lines: lines.length,
    });
    return { id: row!.id };
  }
}

export async function updateQuote(
  db: Db,
  actor: Actor,
  orgId: string,
  quoteId: string,
  input: unknown,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await loadDraftForChange(tx, actor, orgId, quoteId);
    const scope = await authorize(tx, actor, orgId, "finance.invoice.create");
    const data = parseInput(quoteInput, input);
    const lines = priceLines(data.lines);
    await checkLinks(tx, actor, orgId, scope, data);
    const totals = invoiceTotals(lines.map((l) => l.amounts));
    await tx.delete(quoteLines).where(eq(quoteLines.quoteId, quoteId));
    await writeLines(tx, orgId, quoteId, lines);
    await tx
      .update(quotes)
      .set({
        contactId: data.contactId,
        projectId: data.projectId,
        validUntil: data.validUntil,
        notes: data.notes,
        subtotalMinor: totals.subtotal,
        taxMinor: totals.tax,
        totalMinor: totals.total,
        updatedAt: new Date(),
      })
      .where(eq(quotes.id, quoteId));
    await audit(tx, actor, orgId, "finance.quote_updated", quoteId, { lines: lines.length });
  });
}

export async function deleteQuote(db: Db, actor: Actor, orgId: string, quoteId: string) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const quote = await loadDraftForChange(tx, actor, orgId, quoteId);
    await tx.delete(quotes).where(eq(quotes.id, quoteId));
    await audit(tx, actor, orgId, "finance.quote_deleted", quoteId, {
      total: decimal(quote.totalMinor, quote.currency),
    });
  });
}

// ---------- send, answer, invoice ----------

/** Gives the draft the next quote number and locks it (the client has seen it). */
export async function sendQuote(
  db: Db,
  actor: Actor,
  orgId: string,
  quoteId: string,
  input: unknown,
): Promise<{ number: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { quote, mine } = await loadQuote(tx, actor, orgId, quoteId);
    if (!(await mayOn(tx, actor, orgId, "finance.invoice.issue", quote.projectId, mine)))
      throw FORBIDDEN();
    const { issueDate } = parseInput(
      z.object({ issueDate: z.iso.date("Enter a valid date") }),
      input,
    );
    const [current] = await tx
      .select({ status: quotes.status })
      .from(quotes)
      .where(eq(quotes.id, quoteId))
      .for("update");
    if (current?.status !== "draft")
      throw new AppError("CONFLICT", "This quote has already been sent.");
    if (quote.totalMinor <= 0n)
      throw new AppError("VALIDATION", "A quote must total more than zero.");
    if (quote.validUntil < issueDate) {
      throw new AppError("VALIDATION", "'Valid until' can't be before the date it's sent.");
    }
    const [counter] = await tx
      .insert(quoteCounters)
      .values({ orgId, lastNumber: 1 })
      .onConflictDoUpdate({
        target: quoteCounters.orgId,
        set: { lastNumber: sql`${quoteCounters.lastNumber} + 1` },
      })
      .returning({ lastNumber: quoteCounters.lastNumber });
    const number = quoteNumber(counter!.lastNumber);
    await tx
      .update(quotes)
      .set({
        status: "sent",
        number,
        issueDate,
        sentAt: new Date(),
        sentBy: actor.userId,
        updatedAt: new Date(),
      })
      .where(eq(quotes.id, quoteId));
    await audit(tx, actor, orgId, "finance.quote_sent", quoteId, { number, issueDate });
    return { number };
  });
}

/** Records the client's answer. A quote that already became an invoice keeps "accepted". */
export async function decideQuote(
  db: Db,
  actor: Actor,
  orgId: string,
  quoteId: string,
  decision: unknown,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { quote, mine } = await loadQuote(tx, actor, orgId, quoteId);
    if (!(await mayOn(tx, actor, orgId, "finance.invoice.create", quote.projectId, mine)))
      throw FORBIDDEN();
    const next = parseInput(
      z.enum(["accepted", "declined", "sent"], "Choose accepted or declined"),
      decision,
    );
    if (quote.status === "draft") throw new AppError("CONFLICT", "Send the quote first.");
    if (quote.invoiceId) {
      throw new AppError("CONFLICT", "This quote has already been turned into an invoice.");
    }
    if (next === quote.status) return;
    await tx
      .update(quotes)
      .set({
        status: next,
        decidedAt: next === "sent" ? null : new Date(),
        decidedBy: next === "sent" ? null : actor.userId,
        updatedAt: new Date(),
      })
      .where(eq(quotes.id, quoteId));
    await audit(tx, actor, orgId, "finance.quote_decided", quoteId, {
      from: quote.status,
      to: next,
    });
  });
}

/**
 * Turns a sent or accepted quote into a draft invoice with the same client, project and lines.
 * The quote becomes "accepted" and remembers its invoice, so it can't be invoiced twice.
 */
export async function convertQuoteToInvoice(
  db: Db,
  actor: Actor,
  orgId: string,
  quoteId: string,
  input: unknown,
): Promise<{ invoiceId: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { quote, mine } = await loadQuote(tx, actor, orgId, quoteId);
    if (!(await mayOn(tx, actor, orgId, "finance.invoice.create", quote.projectId, mine)))
      throw FORBIDDEN();
    const { dueDate } = parseInput(
      z.object({ dueDate: z.iso.date("Enter a valid due date") }),
      input,
    );
    const [current] = await tx
      .select({ status: quotes.status, invoiceId: quotes.invoiceId })
      .from(quotes)
      .where(eq(quotes.id, quoteId))
      .for("update");
    if (current?.invoiceId)
      throw new AppError("CONFLICT", "This quote has already been turned into an invoice.");
    if (current?.status === "draft") throw new AppError("CONFLICT", "Send the quote first.");
    if (current?.status === "declined") throw new AppError("CONFLICT", "This quote was declined.");

    const lines = await tx
      .select()
      .from(quoteLines)
      .where(eq(quoteLines.quoteId, quoteId))
      .orderBy(asc(quoteLines.position));
    const [inv] = await tx
      .insert(invoices)
      .values({
        orgId,
        contactId: quote.contactId,
        projectId: quote.projectId,
        dueDate,
        notes: quote.notes,
        currency: quote.currency,
        subtotalMinor: quote.subtotalMinor,
        taxMinor: quote.taxMinor,
        totalMinor: quote.totalMinor,
        createdBy: actor.userId,
      })
      .returning({ id: invoices.id });
    await tx.insert(invoiceLines).values(
      lines.map((l) => ({
        orgId,
        invoiceId: inv!.id,
        position: l.position,
        description: l.description,
        itemId: l.itemId,
        quantityHundredths: l.quantityHundredths,
        unitPriceMinor: l.unitPriceMinor,
        taxRateBp: l.taxRateBp,
        subtotalMinor: l.subtotalMinor,
        taxMinor: l.taxMinor,
      })),
    );
    await tx
      .update(quotes)
      .set({
        status: "accepted",
        invoiceId: inv!.id,
        decidedAt: quote.decidedAt ?? new Date(),
        decidedBy: quote.decidedBy ?? actor.userId,
        updatedAt: new Date(),
      })
      .where(eq(quotes.id, quoteId));
    await audit(tx, actor, orgId, "finance.quote_invoiced", quoteId, {
      number: quote.number,
      invoiceId: inv!.id,
    });
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "finance.invoice_created",
      entityType: "invoice",
      entityId: inv!.id,
      data: { fromQuote: quote.number, total: decimal(quote.totalMinor, quote.currency) },
    });
    return { invoiceId: inv!.id };
  });
}

// ---------- read ----------

export const QUOTE_VIEWS = ["all", "draft", "sent", "accepted", "declined", "expired"] as const;
export type QuoteView = (typeof QUOTE_VIEWS)[number];

export type QuoteRow = {
  id: string;
  number: string | null;
  status: QuoteStatus;
  expired: boolean;
  contactId: string;
  contactName: string;
  projectName: string | null;
  projectColor: string | null;
  issueDate: string | null;
  validUntil: string;
  currency: string;
  total: string;
  invoiceId: string | null;
};

const inView = (q: QuoteRow, view: QuoteView) =>
  view === "all" ||
  (view === "expired"
    ? q.expired
    : view === "sent"
      ? q.status === "sent" && !q.expired
      : q.status === view);

/** Quotes the person may see, newest first, with a count for each filter. */
export async function listQuotes(
  db: Db,
  actor: Actor,
  orgId: string,
  view: QuoteView,
  today: string,
): Promise<{
  quotes: QuoteRow[];
  counts: Record<QuoteView, number>;
  canCreate: boolean;
  currency: string;
}> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const readScope = await authorize(tx, actor, orgId, "finance.invoice.read");
    const createScope = await scopeOf(tx, actor, orgId, "finance.invoice.create");
    const mine = readScope === "ALL" ? [] : await myProjectIds(tx, orgId, actor.userId);
    if (readScope !== "ALL" && mine.length === 0) {
      return {
        quotes: [],
        counts: Object.fromEntries(QUOTE_VIEWS.map((v) => [v, 0])) as Record<QuoteView, number>,
        canCreate: false,
        currency: await baseCurrency(tx, orgId),
      };
    }
    const rows = await tx
      .select({
        id: quotes.id,
        number: quotes.number,
        status: quotes.status,
        contactId: contacts.id,
        contactName: contacts.name,
        projectName: projects.name,
        projectColor: projects.color,
        issueDate: quotes.issueDate,
        validUntil: quotes.validUntil,
        currency: quotes.currency,
        totalMinor: quotes.totalMinor,
        invoiceId: quotes.invoiceId,
      })
      .from(quotes)
      .innerJoin(contacts, eq(contacts.id, quotes.contactId))
      .leftJoin(projects, eq(projects.id, quotes.projectId))
      .where(
        and(
          eq(quotes.orgId, orgId),
          readScope === "ALL" ? undefined : inArray(quotes.projectId, mine),
        ),
      )
      .orderBy(desc(quotes.createdAt))
      .limit(500);
    const all: QuoteRow[] = rows.map(({ totalMinor, ...r }) => ({
      ...r,
      status: r.status as QuoteStatus,
      expired: isQuoteExpired(r.status as QuoteStatus, r.validUntil, today),
      total: decimal(totalMinor, r.currency),
    }));
    return {
      quotes: all.filter((q) => inView(q, view)),
      counts: Object.fromEntries(
        QUOTE_VIEWS.map((v) => [v, all.filter((q) => inView(q, v)).length]),
      ) as Record<QuoteView, number>,
      canCreate: createScope !== null,
      currency: await baseCurrency(tx, orgId),
    };
  });
}

export type QuoteDetail = QuoteRow & {
  business: string;
  contactId: string;
  contactEmail: string | null;
  contactPhone: string | null;
  projectId: string | null;
  notes: string | null;
  subtotal: string;
  tax: string;
  invoiceNumber: string | null;
  lines: {
    description: string;
    quantity: string;
    unitPrice: string;
    taxRate: string;
    subtotal: string;
  }[];
  canEdit: boolean;
  canSend: boolean;
  canDecide: boolean;
  canInvoice: boolean;
};

export async function getQuote(
  db: Db,
  actor: Actor,
  orgId: string,
  quoteId: string,
  today: string,
): Promise<QuoteDetail> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { quote, mine } = await loadQuote(tx, actor, orgId, quoteId);
    const [contact] = await tx.select().from(contacts).where(eq(contacts.id, quote.contactId));
    const [project] = quote.projectId
      ? await tx
          .select({ name: projects.name, color: projects.color })
          .from(projects)
          .where(eq(projects.id, quote.projectId))
      : [];
    const [org] = await tx
      .select({ name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, orgId));
    const [inv] = quote.invoiceId
      ? await tx
          .select({ number: invoices.number })
          .from(invoices)
          .where(eq(invoices.id, quote.invoiceId))
      : [];
    const lines = await tx
      .select()
      .from(quoteLines)
      .where(eq(quoteLines.quoteId, quoteId))
      .orderBy(asc(quoteLines.position));
    const may = (p: PermissionKey) => mayOn(tx, actor, orgId, p, quote.projectId, mine);
    const status = quote.status as QuoteStatus;
    const c = quote.currency;
    const create = await may("finance.invoice.create");
    return {
      id: quote.id,
      number: quote.number,
      status,
      expired: isQuoteExpired(status, quote.validUntil, today),
      business: org?.name ?? "",
      contactId: quote.contactId,
      contactName: contact?.name ?? "",
      contactEmail: contact?.email ?? null,
      contactPhone: contact?.phone ?? null,
      projectId: quote.projectId,
      projectName: project?.name ?? null,
      projectColor: project?.color ?? null,
      issueDate: quote.issueDate,
      validUntil: quote.validUntil,
      currency: c,
      notes: quote.notes,
      subtotal: decimal(quote.subtotalMinor, c),
      tax: decimal(quote.taxMinor, c),
      total: decimal(quote.totalMinor, c),
      invoiceId: quote.invoiceId,
      invoiceNumber: inv ? (inv.number ?? "draft") : null,
      lines: lines.map((l) => ({
        description: l.description,
        itemId: l.itemId,
        quantity: formatQuantity(l.quantityHundredths),
        unitPrice: decimal(l.unitPriceMinor, c),
        taxRate: formatTaxRate(l.taxRateBp),
        subtotal: decimal(l.subtotalMinor, c),
      })),
      canEdit: status === "draft" && create,
      canSend: status === "draft" && (await may("finance.invoice.issue")),
      canDecide: status !== "draft" && !quote.invoiceId && create,
      canInvoice: (status === "sent" || status === "accepted") && !quote.invoiceId && create,
    };
  });
}
