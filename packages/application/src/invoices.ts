import {
  auditEvents,
  contacts,
  invoiceCounters,
  invoiceLines,
  invoices,
  organizations,
  projectMembers,
  projects,
  timeEntries,
  withTenant,
  type Db,
  type Tx,
  items,
} from "@obd/db";
import {
  formatQuantity,
  formatTaxRate,
  invoiceNumber,
  invoiceTotals,
  InvoiceMathError,
  isInvoiceOverdue,
  lineAmounts,
  Money,
  parseQuantity,
  parseTaxRate,
  parseUnitPrice,
  resolveScope,
  amountInWords,
  snapshotOf,
  taxInvoiceNumber,
  type TemplateSnapshot,
  type InvoiceStatus,
  type PermissionKey,
} from "@obd/domain";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { authorize, AUTHZ_OPTIONS, loadMember } from "./authorization";
import { AppError } from "./errors";
import { defaultTemplateKey, resolveTemplate } from "./invoice-templates";
import { isUuid, optionalDate, optionalText, optionalUuid, parseInput } from "./input";
import type { Actor } from "./organizations";
import { paymentsOfInvoice, type PaymentRow } from "./payments";
import { returnStockForInvoice, takeStockForInvoice } from "./inventory";

/**
 * Invoices (Blueprint FIN-01/02).
 *  - Anyone with finance.invoice.create writes drafts. A Project Manager (PROJ) only on their projects.
 *  - finance.invoice.issue gives the draft its number (INV-0001, no gaps) and locks it.
 *  - finance.invoice.void cancels an issued invoice that has no payments. The number stays used.
 * Payments (partly paid / paid) come in the next step.
 */

export type { InvoiceStatus } from "@obd/domain";

const FORBIDDEN = () => new AppError("FORBIDDEN", "You don't have permission to do that.");
const NOT_FOUND = () => new AppError("NOT_FOUND", "Invoice not found.");
const MAX_LINES = 100;

// ---------- input ----------

export const lineInput = z.object({
  description: z
    .string()
    .trim()
    .min(1, "Every line needs a description")
    .max(300, "A line description is too long"),
  quantity: z.string().trim().min(1, "Every line needs a quantity"),
  unitPrice: z.string().trim().min(1, "Every line needs a unit price"),
  taxRate: z.string().trim().default(""),
  /** The price-list item the line was picked from (empty for a typed line). */
  itemId: optionalUuid.optional(),
});

export const invoiceInput = z.object({
  contactId: z.uuid("Choose a client"),
  projectId: optionalUuid,
  dueDate: z.iso.date("Enter a valid due date"),
  /** Date of supply, when it differs from the invoice date (tax invoices show both). */
  supplyDate: optionalDate,
  /** Invoice template: "standard", "lk_vat" or a saved template's id. Empty = the business's default. */
  template: z.preprocess((v) => (typeof v === "string" ? v.trim() : ""), z.string().max(40)),
  notes: optionalText(1000),
  lines: z
    .array(lineInput)
    .min(1, "Add at least one line")
    .max(MAX_LINES, `An invoice can have at most ${MAX_LINES} lines`),
});
export type InvoiceInput = z.input<typeof invoiceInput>;

/** Turns the typed lines into exact amounts. Line numbers in messages start at 1. */
export function priceLines(lines: z.infer<typeof lineInput>[]) {
  return lines.map((l, i) => {
    try {
      const quantityHundredths = parseQuantity(l.quantity);
      const unitPriceMinor = parseUnitPrice(l.unitPrice);
      const taxRateBp = parseTaxRate(l.taxRate);
      const amounts = lineAmounts(quantityHundredths, unitPriceMinor, taxRateBp);
      return {
        position: i + 1,
        description: l.description,
        itemId: l.itemId ?? null,
        quantityHundredths,
        unitPriceMinor,
        taxRateBp,
        subtotalMinor: amounts.subtotal,
        taxMinor: amounts.tax,
        amounts,
      };
    } catch (e) {
      if (e instanceof InvoiceMathError)
        throw new AppError("VALIDATION", `Line ${i + 1}: ${e.message}`);
      throw e;
    }
  });
}

// ---------- access ----------

export async function myProjectIds(tx: Tx, orgId: string, userId: string) {
  const rows = await tx
    .select({ id: projectMembers.projectId })
    .from(projectMembers)
    .where(and(eq(projectMembers.orgId, orgId), eq(projectMembers.userId, userId)));
  return rows.map((r) => r.id);
}

export async function scopeOf(tx: Tx, actor: Actor, orgId: string, permission: PermissionKey) {
  const member = await loadMember(tx, actor, orgId);
  return member ? resolveScope(member.roleKey, permission, member.grants, AUTHZ_OPTIONS) : null;
}

/** Can someone with this scope act on an invoice of this project? */
export const covers = (scope: string | null, projectId: string | null, mine: string[]) =>
  scope === "ALL" || (scope !== null && projectId !== null && mine.includes(projectId));

/** Loads an invoice the person may see, or "not found" (we don't reveal that it exists). */
async function loadInvoice(tx: Tx, actor: Actor, orgId: string, invoiceId: string) {
  const readScope = await authorize(tx, actor, orgId, "finance.invoice.read");
  const [invoice] = isUuid(invoiceId)
    ? await tx
        .select()
        .from(invoices)
        .where(and(eq(invoices.id, invoiceId), eq(invoices.orgId, orgId)))
        .limit(1)
    : [];
  if (!invoice) throw NOT_FOUND();
  const mine = readScope === "ALL" ? [] : await myProjectIds(tx, orgId, actor.userId);
  if (!covers(readScope, invoice.projectId, mine)) throw NOT_FOUND();
  return { invoice, mine };
}

/** The client must be in this business; the project too. PROJ scope: one of the person's projects. */
export async function checkLinks(
  tx: Tx,
  actor: Actor,
  orgId: string,
  scope: string,
  data: { contactId: string; projectId: string | null },
) {
  const [c] = await tx
    .select({ id: contacts.id })
    .from(contacts)
    .where(and(eq(contacts.id, data.contactId), eq(contacts.orgId, orgId)));
  if (!c) throw new AppError("VALIDATION", "Choose a client from your list.");
  if (data.projectId) {
    const [p] = await tx
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.id, data.projectId), eq(projects.orgId, orgId)));
    if (!p) throw new AppError("VALIDATION", "Choose a project from your list.");
  }
  if (scope !== "ALL") {
    const mine = await myProjectIds(tx, orgId, actor.userId);
    if (!data.projectId || !mine.includes(data.projectId)) {
      throw new AppError("FORBIDDEN", "You can only do this for a project you're on.");
    }
  }
}

export async function baseCurrency(tx: Tx, orgId: string) {
  const [org] = await tx
    .select({ currency: organizations.baseCurrency })
    .from(organizations)
    .where(eq(organizations.id, orgId));
  return org?.currency ?? "LKR";
}

export const decimal = (minor: bigint, currency: string) =>
  Money.of(minor, currency).toDecimalString();

// ---------- drafts ----------

/** What a new-invoice form needs to know: the currency the invoice will be in. */
export async function invoiceFormDefaults(
  db: Db,
  actor: Actor,
  orgId: string,
): Promise<{ currency: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "finance.invoice.create");
    return { currency: await baseCurrency(tx, orgId) };
  });
}

/** The template key to store: the one chosen (it must exist) or, if none, the business's default. */
export async function chooseTemplate(tx: Tx, orgId: string, wanted: string): Promise<string> {
  if (!wanted) return defaultTemplateKey(tx, orgId);
  const t = await resolveTemplate(tx, orgId, wanted);
  if (t.key !== wanted) throw new AppError("VALIDATION", "Choose a template from the list.");
  return t.key;
}

export async function createInvoice(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
): Promise<{ id: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const scope = await authorize(tx, actor, orgId, "finance.invoice.create");
    const data = parseInput(invoiceInput, input);
    const lines = priceLines(data.lines);
    await checkLinks(tx, actor, orgId, scope, data);
    const currency = await baseCurrency(tx, orgId);
    const totals = invoiceTotals(lines.map((l) => l.amounts));
    const template = await chooseTemplate(tx, orgId, data.template);

    const [row] = await tx
      .insert(invoices)
      .values({
        orgId,
        contactId: data.contactId,
        projectId: data.projectId,
        dueDate: data.dueDate,
        supplyDate: data.supplyDate,
        template,
        notes: data.notes,
        currency,
        subtotalMinor: totals.subtotal,
        taxMinor: totals.tax,
        totalMinor: totals.total,
        createdBy: actor.userId,
      })
      .returning({ id: invoices.id });
    await insertLines(tx, orgId, row!.id, lines);
    await audit(tx, actor, orgId, "finance.invoice_created", row!.id, {
      total: decimal(totals.total, currency),
      currency,
      lines: lines.length,
    });
    return { id: row!.id };
  });
}

export async function insertLines(
  tx: Tx,
  orgId: string,
  invoiceId: string,
  lines: ReturnType<typeof priceLines>,
) {
  const clean = await ownItems(tx, orgId, lines);
  await tx
    .insert(invoiceLines)
    .values(clean.map(({ amounts: _a, ...l }) => ({ orgId, invoiceId, ...l })));
}

/** Keeps a line's link to a price-list item only when the item belongs to this business. */
export async function ownItems<L extends { itemId: string | null }>(
  tx: Tx,
  orgId: string,
  lines: L[],
): Promise<L[]> {
  const ids = [...new Set(lines.map((l) => l.itemId).filter((x): x is string => Boolean(x)))];
  if (!ids.length) return lines;
  const found = await tx
    .select({ id: items.id })
    .from(items)
    .where(and(eq(items.orgId, orgId), inArray(items.id, ids)));
  const ok = new Set(found.map((f) => f.id));
  return lines.map((l) => (l.itemId && !ok.has(l.itemId) ? { ...l, itemId: null } : l));
}

/** Drafts are edited by whoever may create invoices for that project. */
async function loadDraftForChange(tx: Tx, actor: Actor, orgId: string, invoiceId: string) {
  const { invoice, mine } = await loadInvoice(tx, actor, orgId, invoiceId);
  const scope = await scopeOf(tx, actor, orgId, "finance.invoice.create");
  if (
    !covers(
      scope,
      invoice.projectId,
      mine.length ? mine : await myProjectIds(tx, orgId, actor.userId),
    )
  )
    throw FORBIDDEN();
  if (invoice.status !== "draft") {
    throw new AppError("CONFLICT", "This invoice has been issued, so it can't be changed.");
  }
  return { invoice, scope: scope! };
}

export async function updateInvoice(
  db: Db,
  actor: Actor,
  orgId: string,
  invoiceId: string,
  input: unknown,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { invoice, scope } = await loadDraftForChange(tx, actor, orgId, invoiceId);
    const data = parseInput(invoiceInput, input);
    const lines = priceLines(data.lines);
    await checkLinks(tx, actor, orgId, scope, data);
    const totals = invoiceTotals(lines.map((l) => l.amounts));

    await tx.delete(invoiceLines).where(eq(invoiceLines.invoiceId, invoiceId));
    await insertLines(tx, orgId, invoiceId, lines);
    await tx
      .update(invoices)
      .set({
        contactId: data.contactId,
        projectId: data.projectId,
        dueDate: data.dueDate,
        supplyDate: data.supplyDate,
        template: await chooseTemplate(tx, orgId, data.template),
        notes: data.notes,
        subtotalMinor: totals.subtotal,
        taxMinor: totals.tax,
        totalMinor: totals.total,
        updatedAt: new Date(),
      })
      .where(eq(invoices.id, invoiceId));
    await audit(tx, actor, orgId, "finance.invoice_updated", invoiceId, {
      total: {
        from: decimal(invoice.totalMinor, invoice.currency),
        to: decimal(totals.total, invoice.currency),
      },
      lines: lines.length,
    });
  });
}

/** Only drafts can be deleted: they have no number yet, so nothing goes missing from the sequence. */
export async function deleteInvoice(
  db: Db,
  actor: Actor,
  orgId: string,
  invoiceId: string,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { invoice } = await loadDraftForChange(tx, actor, orgId, invoiceId);
    await tx.delete(invoices).where(eq(invoices.id, invoiceId));
    await audit(tx, actor, orgId, "finance.invoice_deleted", invoiceId, {
      total: decimal(invoice.totalMinor, invoice.currency),
      currency: invoice.currency,
    });
  });
}

// ---------- issue and void ----------

/**
 * Gives the draft the next number and locks it. The counter row is updated inside this
 * transaction, so two people issuing at the same moment get consecutive numbers, and a
 * failed issue rolls the counter back: the sequence never has gaps.
 */
export async function issueInvoice(
  db: Db,
  actor: Actor,
  orgId: string,
  invoiceId: string,
  input: unknown,
): Promise<{ number: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { invoice, mine } = await loadInvoice(tx, actor, orgId, invoiceId);
    const scope = await authorize(tx, actor, orgId, "finance.invoice.issue");
    if (!covers(scope, invoice.projectId, mine)) throw FORBIDDEN();
    const { issueDate } = parseInput(
      z.object({ issueDate: z.iso.date("Enter a valid issue date") }),
      input,
    );

    // Re-read with a row lock so two people can't issue the same draft twice.
    const [current] = await tx
      .select({ status: invoices.status })
      .from(invoices)
      .where(eq(invoices.id, invoiceId))
      .for("update");
    if (current?.status !== "draft")
      throw new AppError("CONFLICT", "This invoice has already been issued.");
    if (invoice.totalMinor <= 0n)
      throw new AppError("VALIDATION", "An invoice must total more than zero.");
    if (invoice.dueDate < issueDate) {
      throw new AppError("VALIDATION", "The due date can't be before the issue date.");
    }

    // Who sold to whom, frozen into the invoice: a legal document doesn't change if the business
    // or the client is edited later.
    const [org] = await tx
      .select({
        name: organizations.name,
        vatRegistered: organizations.vatRegistered,
        tin: organizations.tin,
        address: organizations.address,
        phone: organizations.phone,
        seriesCode: organizations.invoiceSeriesCode,
      })
      .from(organizations)
      .where(eq(organizations.id, orgId));
    const [buyer] = await tx
      .select({ name: contacts.name, tin: contacts.tin, address: contacts.address })
      .from(contacts)
      .where(eq(contacts.id, invoice.contactId));
    // The template decides: a Sri Lanka tax invoice template makes a tax invoice.
    const look = await resolveTemplate(tx, orgId, invoice.template);
    const taxInvoice = look.kind === "lk_vat";
    if (taxInvoice && !org?.vatRegistered) {
      throw new AppError(
        "VALIDATION",
        "Tax invoices are for VAT registered businesses. Turn on VAT in Settings → Tax, or choose another template.",
      );
    }
    if (taxInvoice && (!org?.tin || !org.address)) {
      throw new AppError(
        "VALIDATION",
        "A tax invoice shows your TIN and address: add them in Settings → Tax before issuing.",
      );
    }
    const supplyDate = invoice.supplyDate ?? issueDate;
    // Tax invoices use the IRD serial (26JUL_MAIN_1) with their own running number; others INV-0001.
    const [counter] = await tx
      .insert(invoiceCounters)
      .values({ orgId, lastNumber: taxInvoice ? 0 : 1, lastTaxNumber: taxInvoice ? 1 : 0 })
      .onConflictDoUpdate({
        target: invoiceCounters.orgId,
        set: taxInvoice
          ? { lastTaxNumber: sql`${invoiceCounters.lastTaxNumber} + 1` }
          : { lastNumber: sql`${invoiceCounters.lastNumber} + 1` },
      })
      .returning({
        lastNumber: invoiceCounters.lastNumber,
        lastTaxNumber: invoiceCounters.lastTaxNumber,
      });
    const number = taxInvoice
      ? taxInvoiceNumber(issueDate, org!.seriesCode, counter!.lastTaxNumber)
      : invoiceNumber(counter!.lastNumber);

    await tx
      .update(invoices)
      .set({
        status: "issued",
        number,
        issueDate,
        supplyDate,
        template: look.key,
        templateSnapshot: snapshotOf(look),
        taxInvoice,
        sellerName: org?.name ?? null,
        sellerTin: org?.tin ?? null,
        sellerAddress: org?.address ?? null,
        sellerPhone: org?.phone ?? null,
        buyerName: buyer?.name ?? null,
        buyerTin: buyer?.tin ?? null,
        buyerAddress: buyer?.address ?? null,
        issuedAt: new Date(),
        issuedBy: actor.userId,
        updatedAt: new Date(),
      })
      .where(eq(invoices.id, invoiceId));
    // counted products on the invoice come out of stock
    await takeStockForInvoice(tx, orgId, actor.userId, invoiceId, number, issueDate);
    await audit(tx, actor, orgId, "finance.invoice_issued", invoiceId, {
      number,
      taxInvoice,
      total: decimal(invoice.totalMinor, invoice.currency),
      currency: invoice.currency,
      issueDate,
    });
    return { number };
  });
}

/** Cancels an issued invoice. It keeps its number (the sequence has no gaps) and can't be changed again. */
export async function voidInvoice(
  db: Db,
  actor: Actor,
  orgId: string,
  invoiceId: string,
  input: unknown,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { invoice, mine } = await loadInvoice(tx, actor, orgId, invoiceId);
    const scope = await authorize(tx, actor, orgId, "finance.invoice.void");
    if (!covers(scope, invoice.projectId, mine)) throw FORBIDDEN();
    const { reason } = parseInput(
      z.object({
        reason: z
          .string()
          .trim()
          .min(3, "Say why the invoice is void")
          .max(300, "Keep the reason short"),
      }),
      input,
    );
    const [current] = await tx
      .select({ status: invoices.status, paidMinor: invoices.paidMinor })
      .from(invoices)
      .where(eq(invoices.id, invoiceId))
      .for("update");
    if (current?.status === "draft") {
      throw new AppError("CONFLICT", "A draft can't be voided. Delete it instead.");
    }
    if (current?.status === "void") throw new AppError("CONFLICT", "This invoice is already void.");
    if ((current?.paidMinor ?? 0n) > 0n) {
      throw new AppError("CONFLICT", "This invoice has payments. Reverse them before voiding it.");
    }
    await tx
      .update(invoices)
      .set({
        status: "void",
        voidedAt: new Date(),
        voidedBy: actor.userId,
        voidReason: reason,
        updatedAt: new Date(),
      })
      .where(eq(invoices.id, invoiceId));
    // stock it took out goes back
    await returnStockForInvoice(
      tx,
      orgId,
      actor.userId,
      invoiceId,
      invoice.number,
      new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo" }).format(new Date()),
    );
    // time billed on this invoice can be billed again
    await tx
      .update(timeEntries)
      .set({ invoiceId: null, updatedAt: new Date() })
      .where(and(eq(timeEntries.orgId, orgId), eq(timeEntries.invoiceId, invoiceId)));
    await audit(tx, actor, orgId, "finance.invoice_voided", invoiceId, {
      number: invoice.number,
      reason,
    });
  });
}

// ---------- read ----------

export type InvoiceView = "all" | "draft" | "unpaid" | "overdue" | "paid" | "void";
export const INVOICE_VIEWS = ["all", "draft", "unpaid", "overdue", "paid", "void"] as const;

export type InvoiceSummaryRow = {
  id: string;
  number: string | null;
  status: InvoiceStatus;
  overdue: boolean;
  contactId: string;
  contactName: string;
  projectName: string | null;
  projectColor: string | null;
  issueDate: string | null;
  dueDate: string;
  currency: string;
  total: string;
  balance: string; // what the client still owes (0 for drafts and void)
};

export type InvoiceList = {
  invoices: InvoiceSummaryRow[];
  currency: string;
  outstanding: string; // owed on issued, not-yet-paid invoices
  overdue: string; // part of that which is past due
  canCreate: boolean;
  /** How many invoices each filter would show, for the counts on the filter pills. */
  counts: Record<InvoiceView, number>;
};

/** Invoices the person may see, newest first, plus what clients owe. `today` is the business's date. */
export async function listInvoices(
  db: Db,
  actor: Actor,
  orgId: string,
  view: InvoiceView,
  today: string,
): Promise<InvoiceList> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const scope = await authorize(tx, actor, orgId, "finance.invoice.read");
    const currency = await baseCurrency(tx, orgId);
    const canCreate = Boolean(await scopeOf(tx, actor, orgId, "finance.invoice.create"));
    const where = [eq(invoices.orgId, orgId)];
    if (scope !== "ALL") {
      const mine = await myProjectIds(tx, orgId, actor.userId);
      if (mine.length === 0) {
        const counts = Object.fromEntries(INVOICE_VIEWS.map((v) => [v, 0])) as Record<
          InvoiceView,
          number
        >;
        return { invoices: [], currency, outstanding: "0.00", overdue: "0.00", canCreate, counts };
      }
      where.push(inArray(invoices.projectId, mine));
    }

    const rows = await tx
      .select({
        id: invoices.id,
        number: invoices.number,
        status: invoices.status,
        contactId: contacts.id,
        contactName: contacts.name,
        projectName: projects.name,
        projectColor: projects.color,
        issueDate: invoices.issueDate,
        dueDate: invoices.dueDate,
        currency: invoices.currency,
        totalMinor: invoices.totalMinor,
        paidMinor: invoices.paidMinor,
      })
      .from(invoices)
      .innerJoin(contacts, eq(contacts.id, invoices.contactId))
      .leftJoin(projects, eq(projects.id, invoices.projectId))
      .where(and(...where))
      .orderBy(
        sql`${invoices.status} = 'draft' desc`,
        desc(invoices.issueDate),
        desc(invoices.number),
        desc(invoices.createdAt),
      );

    let outstanding = 0n;
    let overdue = 0n;
    const all = rows.map(({ totalMinor, paidMinor, ...r }) => {
      const status = r.status as InvoiceStatus;
      const owed = status === "issued" || status === "partly_paid" ? totalMinor - paidMinor : 0n;
      const isOverdue = isInvoiceOverdue(status, r.dueDate, today);
      if (r.currency === currency) {
        outstanding += owed;
        if (isOverdue) overdue += owed;
      }
      return {
        ...r,
        status,
        overdue: isOverdue,
        total: decimal(totalMinor, r.currency),
        balance: decimal(owed, r.currency),
      };
    });
    const inView = (view: InvoiceView, i: InvoiceSummaryRow) =>
      view === "all" ||
      (view === "draft" && i.status === "draft") ||
      (view === "unpaid" && (i.status === "issued" || i.status === "partly_paid")) ||
      (view === "overdue" && i.overdue) ||
      (view === "paid" && i.status === "paid") ||
      (view === "void" && i.status === "void");
    return {
      invoices: all.filter((i) => inView(view, i)),
      counts: Object.fromEntries(
        INVOICE_VIEWS.map((v) => [v, all.filter((i) => inView(v, i)).length]),
      ) as Record<InvoiceView, number>,
      currency,
      outstanding: decimal(outstanding, currency),
      overdue: decimal(overdue, currency),
      canCreate,
    };
  });
}

export type InvoiceLineView = {
  description: string;
  quantity: string; // "1.5"
  unitPrice: string; // "12500.00"
  taxRate: string; // "18"
  subtotal: string;
  tax: string;
};

/** Seller or buyer as printed on the invoice (frozen once issued). */
export type InvoiceParty = {
  name: string;
  tin: string | null;
  address: string | null;
  phone: string | null;
};

export type InvoiceDetail = InvoiceSummaryRow & {
  business: string;
  /** A Sri Lankan VAT tax invoice ("TAX INVOICE"); for drafts, whether it will be one when issued. */
  taxInvoice: boolean;
  /** The template chosen for it, and how it looks (frozen once issued). */
  templateKey: string;
  look: TemplateSnapshot;
  supplyDate: string | null;
  seller: InvoiceParty;
  buyer: InvoiceParty;
  /** The total written out, e.g. "Sri Lanka Rupees Five Thousand Only". */
  totalInWords: string;
  contactId: string;
  contactEmail: string | null;
  contactPhone: string | null;
  projectId: string | null;
  notes: string | null;
  subtotal: string;
  tax: string;
  paid: string;
  voidReason: string | null;
  lines: InvoiceLineView[];
  payments: PaymentRow[]; // empty if the person can't see payments
  canEdit: boolean;
  canIssue: boolean;
  canVoid: boolean;
  canRecordPayment: boolean;
  canReversePayment: boolean;
};

export async function getInvoice(
  db: Db,
  actor: Actor,
  orgId: string,
  invoiceId: string,
  today: string,
): Promise<InvoiceDetail> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { invoice, mine: readMine } = await loadInvoice(tx, actor, orgId, invoiceId);
    const mine = readMine.length ? readMine : await myProjectIds(tx, orgId, actor.userId);
    const [contact] = await tx.select().from(contacts).where(eq(contacts.id, invoice.contactId));
    const [project] = invoice.projectId
      ? await tx
          .select({ name: projects.name, color: projects.color })
          .from(projects)
          .where(eq(projects.id, invoice.projectId))
      : [];
    const [org] = await tx
      .select({
        name: organizations.name,
        vatRegistered: organizations.vatRegistered,
        tin: organizations.tin,
        address: organizations.address,
        phone: organizations.phone,
      })
      .from(organizations)
      .where(eq(organizations.id, orgId));
    const issued = invoice.status !== "draft";
    // issued: the look it was issued with; draft: its template as it is today
    const look: TemplateSnapshot =
      issued && invoice.templateSnapshot
        ? (invoice.templateSnapshot as TemplateSnapshot)
        : snapshotOf(await resolveTemplate(tx, orgId, invoice.template));
    const lines = await tx
      .select()
      .from(invoiceLines)
      .where(eq(invoiceLines.invoiceId, invoiceId))
      .orderBy(asc(invoiceLines.position));

    const may = async (p: PermissionKey) =>
      covers(await scopeOf(tx, actor, orgId, p), invoice.projectId, mine);
    const status = invoice.status as InvoiceStatus;
    const owed =
      status === "issued" || status === "partly_paid" ? invoice.totalMinor - invoice.paidMinor : 0n;
    const c = invoice.currency;
    return {
      id: invoice.id,
      number: invoice.number,
      status,
      overdue: isInvoiceOverdue(status, invoice.dueDate, today),
      business: (issued ? invoice.sellerName : null) ?? org?.name ?? "",
      taxInvoice: issued ? invoice.taxInvoice : look.kind === "lk_vat",
      templateKey: invoice.template,
      look,
      supplyDate: invoice.supplyDate,
      // issued: exactly what was printed; draft: today's details
      seller: issued
        ? {
            name: invoice.sellerName ?? org?.name ?? "",
            tin: invoice.sellerTin,
            address: invoice.sellerAddress,
            phone: invoice.sellerPhone,
          }
        : {
            name: org?.name ?? "",
            tin: org?.tin ?? null,
            address: org?.address ?? null,
            phone: org?.phone ?? null,
          },
      buyer: issued
        ? {
            name: invoice.buyerName ?? contact?.name ?? "",
            tin: invoice.buyerTin,
            address: invoice.buyerAddress,
            phone: contact?.phone ?? null,
          }
        : {
            name: contact?.name ?? "",
            tin: contact?.tin ?? null,
            address: contact?.address ?? null,
            phone: contact?.phone ?? null,
          },
      totalInWords: amountInWords(invoice.totalMinor, c),
      contactId: invoice.contactId,
      contactName: contact?.name ?? "",
      contactEmail: contact?.email ?? null,
      contactPhone: contact?.phone ?? null,
      projectId: invoice.projectId,
      projectName: project?.name ?? null,
      projectColor: project?.color ?? null,
      issueDate: invoice.issueDate,
      dueDate: invoice.dueDate,
      currency: c,
      notes: invoice.notes,
      subtotal: decimal(invoice.subtotalMinor, c),
      tax: decimal(invoice.taxMinor, c),
      total: decimal(invoice.totalMinor, c),
      paid: decimal(invoice.paidMinor, c),
      balance: decimal(owed, c),
      voidReason: invoice.voidReason,
      lines: lines.map((l) => ({
        description: l.description,
        itemId: l.itemId,
        quantity: formatQuantity(l.quantityHundredths),
        unitPrice: decimal(l.unitPriceMinor, c),
        taxRate: formatTaxRate(l.taxRateBp),
        subtotal: decimal(l.subtotalMinor, c),
        tax: decimal(l.taxMinor, c),
      })),
      canEdit: status === "draft" && (await may("finance.invoice.create")),
      canIssue: status === "draft" && (await may("finance.invoice.issue")),
      payments: (await may("finance.payment.read"))
        ? await paymentsOfInvoice(tx, orgId, invoiceId)
        : [],
      canRecordPayment: owed > 0n && (await may("finance.payment.post")),
      canReversePayment: await may("finance.payment.reverse"),
      canVoid:
        (status === "issued" || status === "partly_paid") &&
        invoice.paidMinor === 0n &&
        (await may("finance.invoice.void")),
    };
  });
}

// ---------- helpers ----------

async function audit(
  tx: Tx,
  actor: Actor,
  orgId: string,
  action: string,
  invoiceId: string,
  data: Record<string, unknown>,
) {
  await tx.insert(auditEvents).values({
    orgId,
    actorType: "user",
    actorUserId: actor.userId,
    action,
    entityType: "invoice",
    entityId: invoiceId,
    data,
  });
}
