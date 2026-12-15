import {
  auditEvents,
  bankImports,
  bankLines,
  contacts,
  financeCategories,
  financeEntries,
  invoicePayments,
  invoices,
  organizations,
  withTenant,
  type Db,
  type Tx,
} from "@obd/db";
import {
  addDays,
  DATE_FORMATS,
  guessMapping,
  lineFingerprints,
  Money,
  parseCsv,
  readStatement,
  type BankMapping,
} from "@obd/domain";
import { and, asc, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { authorize, getAccess } from "./authorization";
import { AppError } from "./errors";
import { insertEntry } from "./finance";
import { isUuid, optionalUuid, parseInput } from "./input";
import type { Actor } from "./organizations";
import { insertPayment } from "./payments";

/**
 * Bank statements: upload your bank's CSV, say which column is which, then go through the lines.
 * Each line is matched to a record already in the app (an invoice payment, income or expense),
 * recorded as a new one, or ignored (transfers between your own accounts, for example).
 *
 * Who: people who record invoice payments (Owners and finance managers). Recording a line as
 * income or an expense also needs permission to create those records for the whole business.
 */

const NOT_FOUND = () => new AppError("NOT_FOUND", "Bank statement not found.");
const LINE_NOT_FOUND = () => new AppError("NOT_FOUND", "Statement line not found.");
const MATCH_DAYS = 5;

async function currencyOf(tx: Tx, orgId: string) {
  const [org] = await tx
    .select({ currency: organizations.baseCurrency })
    .from(organizations)
    .where(eq(organizations.id, orgId));
  return org?.currency ?? "LKR";
}
const money = (minor: bigint, currency: string) => Money.of(minor, currency).toDecimalString();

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
    entityType: "bank_import",
    entityId: id,
    data,
  });
}

// ---------- uploading ----------

const uploadInput = z.object({
  accountName: z
    .string()
    .trim()
    .min(2, "Name the account, e.g. Commercial Bank current")
    .max(80, "The account name is too long"),
  fileName: z.string().trim().min(1).max(200),
  text: z.string().max(2_000_000, "That file is too big. Split it into shorter periods."),
});

/** Stores the uploaded CSV and guesses its columns; the person confirms them next. */
export async function uploadStatement(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
): Promise<{ id: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "finance.payment.post");
    const data = parseInput(uploadInput, input);
    if (!/\.(csv|txt)$/i.test(data.fileName))
      throw new AppError(
        "VALIDATION",
        "Upload the statement as a CSV file. Most banks offer CSV next to PDF in online banking.",
      );
    const rows = parseCsv(data.text);
    if (rows.length < 2) throw new AppError("VALIDATION", "That file has no rows to import.");
    const [row] = await tx
      .insert(bankImports)
      .values({
        orgId,
        accountName: data.accountName,
        fileName: data.fileName,
        rawCsv: data.text,
        mapping: guessMapping(rows),
        createdBy: actor.userId,
      })
      .returning({ id: bankImports.id });
    await audit(tx, actor, orgId, "bank.statement_uploaded", row!.id, {
      account: data.accountName,
      file: data.fileName,
      rows: rows.length,
    });
    return { id: row!.id };
  });
}

const column = z.preprocess(
  (v) => (v === "" || v == null ? null : Number(v)),
  z.number().int().min(0).max(60).nullable(),
);
export const mappingInput = z
  .object({
    headerRow: z.coerce.number().int().min(0).max(30),
    date: z.coerce.number("Choose the date column").int().min(0).max(60),
    description: z.coerce.number("Choose the description column").int().min(0).max(60),
    money: z.enum(["split", "signed"]),
    debit: column,
    credit: column,
    amount: column,
    balance: column,
    dateFormat: z.enum(DATE_FORMATS, "Choose how dates are written"),
  })
  .refine(
    (m) => (m.money === "split" ? m.debit !== null && m.credit !== null : m.amount !== null),
    {
      message: "Choose the money columns",
    },
  );

/** Reads the lines with the confirmed columns and stores them. Lines already imported are skipped. */
export async function importStatement(
  db: Db,
  actor: Actor,
  orgId: string,
  importId: string,
  input: unknown,
): Promise<{ imported: number; skipped: number; problems: string[] }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "finance.payment.post");
    const imp = await loadImport(tx, orgId, importId);
    if (imp.status !== "mapping" || imp.rawCsv === null)
      throw new AppError("CONFLICT", "This statement has already been imported.");
    const mapping = parseInput(mappingInput, input) as BankMapping;
    const { lines, problems } = readStatement(parseCsv(imp.rawCsv), mapping);
    if (lines.length === 0)
      throw new AppError(
        "VALIDATION",
        "No lines could be read with these columns. Check the date column and date format.",
      );
    const prints = lineFingerprints(lines);
    const inserted = await tx
      .insert(bankLines)
      .values(
        lines.map((l, i) => ({
          orgId,
          importId,
          lineDate: l.date,
          description: l.description,
          amountMinor: l.amountMinor,
          balanceMinor: l.balanceMinor,
          fingerprint: prints[i]!,
        })),
      )
      .onConflictDoNothing({ target: [bankLines.orgId, bankLines.fingerprint] })
      .returning({ id: bankLines.id });
    const dates = lines.map((l) => l.date).sort();
    await tx
      .update(bankImports)
      .set({
        status: "imported",
        rawCsv: null,
        mapping,
        lineCount: inserted.length,
        skippedCount: lines.length - inserted.length,
        firstDate: dates[0],
        lastDate: dates.at(-1),
      })
      .where(eq(bankImports.id, importId));
    await audit(tx, actor, orgId, "bank.statement_imported", importId, {
      lines: inserted.length,
      skipped: lines.length - inserted.length,
      problems: problems.length,
    });
    return { imported: inserted.length, skipped: lines.length - inserted.length, problems };
  });
}

async function loadImport(tx: Tx, orgId: string, id: string) {
  const [imp] = isUuid(id)
    ? await tx
        .select()
        .from(bankImports)
        .where(and(eq(bankImports.id, id), eq(bankImports.orgId, orgId)))
    : [];
  if (!imp) throw NOT_FOUND();
  return imp;
}

export async function deleteStatement(db: Db, actor: Actor, orgId: string, id: string) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "finance.payment.post");
    const imp = await loadImport(tx, orgId, id);
    await tx.delete(bankImports).where(eq(bankImports.id, id));
    await audit(tx, actor, orgId, "bank.statement_deleted", id, { file: imp.fileName });
  });
}

// ---------- reading ----------

export type BankImportSummary = {
  id: string;
  accountName: string;
  fileName: string;
  status: "mapping" | "imported";
  lineCount: number;
  skippedCount: number;
  firstDate: string | null;
  lastDate: string | null;
  /** Lines still to go through. */
  todo: number;
  createdAt: Date;
};

export async function listStatements(
  db: Db,
  actor: Actor,
  orgId: string,
): Promise<{ imports: BankImportSummary[]; accounts: string[] }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "finance.payment.read");
    const rows = await tx
      .select({
        id: bankImports.id,
        accountName: bankImports.accountName,
        fileName: bankImports.fileName,
        status: bankImports.status,
        lineCount: bankImports.lineCount,
        skippedCount: bankImports.skippedCount,
        firstDate: bankImports.firstDate,
        lastDate: bankImports.lastDate,
        createdAt: bankImports.createdAt,
        todo: sql<number>`(select count(*)::int from ${bankLines} l where l.import_id = "bank_imports"."id" and l.status = 'new')`,
      })
      .from(bankImports)
      .where(eq(bankImports.orgId, orgId))
      .orderBy(desc(bankImports.createdAt))
      .limit(200);
    return {
      imports: rows.map((r) => ({ ...r, status: r.status as "mapping" | "imported" })),
      accounts: [...new Set(rows.map((r) => r.accountName))].sort(),
    };
  });
}

/** A record a line could be, shown as a suggestion. */
export type BankSuggestion = {
  /** "payment"/"income"/"expense" = already in the app; "invoice" = record a payment for it. */
  kind: "payment" | "income" | "expense" | "invoice";
  id: string;
  label: string;
  date: string | null;
  /** The invoice number appears in the bank's description. */
  strong: boolean;
};

export type BankLineRow = {
  id: string;
  date: string;
  description: string;
  /** Signed decimal: "-12450.00" is money out. */
  amount: string;
  balance: string | null;
  status: "new" | "matched" | "recorded" | "ignored";
  /** What it's linked to, for matched and recorded lines. */
  linked: {
    kind: "payment" | "income" | "expense";
    id: string;
    label: string;
    href: string;
  } | null;
  suggestion: BankSuggestion | null;
};

export type BankStatement = {
  id: string;
  accountName: string;
  fileName: string;
  status: "mapping" | "imported";
  currency: string;
  /** While mapping: the file's first rows, the columns guessed, and lines read with them. */
  preview: {
    rows: string[][];
    columns: number;
    mapping: BankMapping | null;
    sample: { date: string; description: string; amount: string }[];
    problems: string[];
  } | null;
  lines: BankLineRow[];
  counts: { new: number; matched: number; recorded: number; ignored: number };
  totals: { moneyIn: string; moneyOut: string };
  canRecordIncome: boolean;
  canRecordExpense: boolean;
  categories: { id: string; kind: string; name: string }[];
};

/** One statement: the column check while mapping, or its lines with suggested matches. */
export async function getStatement(
  db: Db,
  actor: Actor,
  orgId: string,
  id: string,
  mappingOverride?: unknown,
): Promise<BankStatement> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "finance.payment.read");
    const imp = await loadImport(tx, orgId, id);
    const currency = await currencyOf(tx, orgId);
    const access = await getAccess(tx, actor, orgId);
    const canRecordIncome = access?.permissions["finance.income.create"] === "ALL";
    const canRecordExpense = access?.permissions["finance.expense.create"] === "ALL";
    const base = {
      id: imp.id,
      accountName: imp.accountName,
      fileName: imp.fileName,
      status: imp.status as "mapping" | "imported",
      currency,
      canRecordIncome,
      canRecordExpense,
    };

    if (imp.status === "mapping") {
      const rows = parseCsv(imp.rawCsv ?? "");
      let mapping = (imp.mapping as BankMapping | null) ?? null;
      if (mappingOverride) {
        const parsed = mappingInput.safeParse(mappingOverride);
        if (parsed.success) mapping = parsed.data as BankMapping;
      }
      const read = mapping ? readStatement(rows, mapping) : { lines: [], problems: [] };
      return {
        ...base,
        preview: {
          rows: rows.slice(0, 14),
          columns: Math.max(...rows.slice(0, 30).map((r) => r.length)),
          mapping,
          sample: read.lines.slice(0, 8).map((l) => ({
            date: l.date,
            description: l.description,
            amount: money(l.amountMinor, currency),
          })),
          problems: read.problems.slice(0, 5),
        },
        lines: [],
        counts: { new: 0, matched: 0, recorded: 0, ignored: 0 },
        totals: { moneyIn: "0.00", moneyOut: "0.00" },
        categories: [],
      };
    }

    const lines = await tx
      .select()
      .from(bankLines)
      .where(eq(bankLines.importId, id))
      .orderBy(asc(bankLines.lineDate), asc(bankLines.createdAt));
    const links = await linkedLabels(tx, orgId, lines);
    const suggestions = await suggest(tx, orgId, lines);
    const categories = await tx
      .select({
        id: financeCategories.id,
        kind: financeCategories.kind,
        name: financeCategories.name,
      })
      .from(financeCategories)
      .where(and(eq(financeCategories.orgId, orgId), isNull(financeCategories.archivedAt)))
      .orderBy(asc(financeCategories.name));
    const counts = { new: 0, matched: 0, recorded: 0, ignored: 0 };
    let moneyIn = 0n;
    let moneyOut = 0n;
    for (const l of lines) {
      counts[l.status as keyof typeof counts]++;
      if (l.amountMinor > 0n) moneyIn += l.amountMinor;
      else moneyOut -= l.amountMinor;
    }
    return {
      ...base,
      preview: null,
      lines: lines.map((l) => ({
        id: l.id,
        date: l.lineDate,
        description: l.description,
        amount: money(l.amountMinor, currency),
        balance: l.balanceMinor === null ? null : money(l.balanceMinor, currency),
        status: l.status as BankLineRow["status"],
        linked: l.matchId ? (links.get(l.matchId) ?? null) : null,
        suggestion: l.status === "new" ? (suggestions.get(l.id) ?? null) : null,
      })),
      counts,
      totals: { moneyIn: money(moneyIn, currency), moneyOut: money(moneyOut, currency) },
      categories,
    };
  });
}

type LineRow = typeof bankLines.$inferSelect;

/** Labels and links for the records lines are matched to. */
async function linkedLabels(tx: Tx, orgId: string, lines: LineRow[]) {
  const out = new Map<string, NonNullable<BankLineRow["linked"]>>();
  const paymentIds = lines.filter((l) => l.matchType === "invoice_payment").map((l) => l.matchId!);
  const entryIds = lines.filter((l) => l.matchType === "finance_entry").map((l) => l.matchId!);
  if (paymentIds.length) {
    const rows = await tx
      .select({
        id: invoicePayments.id,
        invoiceId: invoices.id,
        number: invoices.number,
        client: contacts.name,
      })
      .from(invoicePayments)
      .innerJoin(invoices, eq(invoices.id, invoicePayments.invoiceId))
      .innerJoin(contacts, eq(contacts.id, invoices.contactId))
      .where(inArray(invoicePayments.id, paymentIds));
    for (const r of rows)
      out.set(r.id, {
        kind: "payment",
        id: r.id,
        label: `Payment for ${r.number ?? "invoice"} · ${r.client}`,
        href: `/dashboard/finance/invoices/${r.invoiceId}`,
      });
  }
  if (entryIds.length) {
    const rows = await tx
      .select({
        id: financeEntries.id,
        kind: financeEntries.kind,
        description: financeEntries.description,
      })
      .from(financeEntries)
      .where(inArray(financeEntries.id, entryIds));
    for (const r of rows)
      out.set(r.id, {
        kind: r.kind as "income" | "expense",
        id: r.id,
        label: `${r.kind === "income" ? "Income" : "Expense"}: ${r.description}`,
        href: `/dashboard/finance/${r.kind === "income" ? "income" : "expenses"}/${r.id}`,
      });
  }
  return out;
}

/**
 * Suggests a record for each line still to do: an invoice payment, income or expense with the
 * same amount within a few days that no other line has, or an unpaid invoice whose balance is
 * the amount (best when its number is in the bank's description). Each record is suggested once.
 */
async function suggest(tx: Tx, orgId: string, lines: LineRow[]) {
  const todo = lines.filter((l) => l.status === "new");
  const out = new Map<string, BankSuggestion>();
  if (!todo.length) return out;
  const dates = todo.map((l) => l.lineDate).sort();
  const from = addDays(dates[0]!, -MATCH_DAYS);
  const to = addDays(dates.at(-1)!, MATCH_DAYS);
  const notLinked = (table: "invoice_payment" | "finance_entry", col: unknown) =>
    sql`not exists (select 1 from ${bankLines} bl where bl.match_type = ${table} and bl.match_id = ${col})`;

  const payments = await tx
    .select({
      id: invoicePayments.id,
      date: invoicePayments.paymentDate,
      amount: invoicePayments.amountMinor,
      number: invoices.number,
      client: contacts.name,
    })
    .from(invoicePayments)
    .innerJoin(invoices, eq(invoices.id, invoicePayments.invoiceId))
    .innerJoin(contacts, eq(contacts.id, invoices.contactId))
    .where(
      and(
        eq(invoicePayments.orgId, orgId),
        isNull(invoicePayments.reversedAt),
        gte(invoicePayments.paymentDate, from),
        lte(invoicePayments.paymentDate, to),
        notLinked("invoice_payment", sql`"invoice_payments"."id"`),
      ),
    );
  const entries = await tx
    .select({
      id: financeEntries.id,
      kind: financeEntries.kind,
      date: financeEntries.entryDate,
      amount: financeEntries.amountMinor,
      description: financeEntries.description,
    })
    .from(financeEntries)
    .where(
      and(
        eq(financeEntries.orgId, orgId),
        isNull(financeEntries.deletedAt),
        gte(financeEntries.entryDate, from),
        lte(financeEntries.entryDate, to),
        notLinked("finance_entry", sql`"finance_entries"."id"`),
      ),
    );
  const open = await tx
    .select({
      id: invoices.id,
      number: invoices.number,
      owed: sql<string>`(${invoices.totalMinor} - ${invoices.paidMinor})::text`,
      client: contacts.name,
      dueDate: invoices.dueDate,
    })
    .from(invoices)
    .innerJoin(contacts, eq(contacts.id, invoices.contactId))
    .where(and(eq(invoices.orgId, orgId), inArray(invoices.status, ["issued", "partly_paid"])));

  const used = new Set<string>();
  const gap = (a: string, b: string) =>
    Math.abs(new Date(`${a}T00:00:00Z`).getTime() - new Date(`${b}T00:00:00Z`).getTime()) /
    86400000;
  const closest = <T extends { id: string; date: string }>(list: T[], line: LineRow) =>
    list
      .filter((c) => !used.has(c.id) && gap(c.date, line.lineDate) <= MATCH_DAYS)
      .sort((a, b) => gap(a.date, line.lineDate) - gap(b.date, line.lineDate))[0];

  for (const line of todo) {
    const size = line.amountMinor < 0n ? -line.amountMinor : line.amountMinor;
    let s: BankSuggestion | null = null;
    if (line.amountMinor > 0n) {
      const p = closest(
        payments.filter((x) => x.amount === size),
        line,
      );
      if (p)
        s = {
          kind: "payment",
          id: p.id,
          label: `Payment for ${p.number ?? "invoice"} · ${p.client}`,
          date: p.date,
          strong: Boolean(
            p.number && line.description.toUpperCase().includes(p.number.toUpperCase()),
          ),
        };
      if (!s) {
        const e = closest(
          entries.filter((x) => x.kind === "income" && x.amount === size),
          line,
        );
        if (e)
          s = {
            kind: "income",
            id: e.id,
            label: `Income: ${e.description}`,
            date: e.date,
            strong: false,
          };
      }
      if (!s) {
        const candidates = open.filter((i) => !used.has(i.id) && BigInt(i.owed) === size);
        const named = candidates.find(
          (i) => i.number && line.description.toUpperCase().includes(i.number.toUpperCase()),
        );
        const pick = named ?? (candidates.length === 1 ? candidates[0] : undefined);
        if (pick)
          s = {
            kind: "invoice",
            id: pick.id,
            label: `Record payment for ${pick.number} · ${pick.client}`,
            date: pick.dueDate,
            strong: Boolean(named),
          };
      }
    } else {
      const e = closest(
        entries.filter((x) => x.kind === "expense" && x.amount === size),
        line,
      );
      if (e)
        s = {
          kind: "expense",
          id: e.id,
          label: `Expense: ${e.description}`,
          date: e.date,
          strong: false,
        };
    }
    if (s) {
      used.add(s.id);
      out.set(line.id, s);
    }
  }
  return out;
}

// ---------- going through the lines ----------

async function loadLine(tx: Tx, orgId: string, id: string) {
  const [line] = isUuid(id)
    ? await tx
        .select()
        .from(bankLines)
        .where(and(eq(bankLines.id, id), eq(bankLines.orgId, orgId)))
        .for("update")
    : [];
  if (!line) throw LINE_NOT_FOUND();
  return line;
}

async function setLine(
  tx: Tx,
  actor: Actor,
  id: string,
  status: BankLineRow["status"],
  match: { type: "invoice_payment" | "finance_entry"; id: string } | null,
) {
  await tx
    .update(bankLines)
    .set({
      status,
      matchType: match?.type ?? null,
      matchId: match?.id ?? null,
      handledBy: status === "new" ? null : actor.userId,
      handledAt: status === "new" ? null : new Date(),
    })
    .where(eq(bankLines.id, id));
}

const matchInput = z.object({
  kind: z.enum(["payment", "income", "expense"]),
  id: z.uuid(),
});

/** Links a line to a record already in the app (same amount, money in or out the right way). */
export async function matchBankLine(
  db: Db,
  actor: Actor,
  orgId: string,
  lineId: string,
  input: unknown,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "finance.payment.post");
    const line = await loadLine(tx, orgId, lineId);
    if (line.status !== "new")
      throw new AppError("CONFLICT", "This line has already been dealt with.");
    const target = parseInput(matchInput, input);
    const size = line.amountMinor < 0n ? -line.amountMinor : line.amountMinor;
    let amount: bigint | undefined;
    let type: "invoice_payment" | "finance_entry";
    if (target.kind === "payment") {
      if (line.amountMinor < 0n)
        throw new AppError("VALIDATION", "Money going out can't be an invoice payment.");
      const [p] = await tx
        .select({ amount: invoicePayments.amountMinor })
        .from(invoicePayments)
        .where(
          and(
            eq(invoicePayments.id, target.id),
            eq(invoicePayments.orgId, orgId),
            isNull(invoicePayments.reversedAt),
          ),
        );
      amount = p?.amount;
      type = "invoice_payment";
    } else {
      const [e] = await tx
        .select({ amount: financeEntries.amountMinor, kind: financeEntries.kind })
        .from(financeEntries)
        .where(
          and(
            eq(financeEntries.id, target.id),
            eq(financeEntries.orgId, orgId),
            isNull(financeEntries.deletedAt),
          ),
        );
      if (e && e.kind !== target.kind) amount = undefined;
      else amount = e?.amount;
      if ((target.kind === "income") !== line.amountMinor > 0n)
        throw new AppError("VALIDATION", "Money in matches income; money out matches an expense.");
      type = "finance_entry";
    }
    if (amount === undefined) throw new AppError("NOT_FOUND", "That record wasn't found.");
    if (amount !== size)
      throw new AppError("VALIDATION", "The amounts are different, so these can't be matched.");
    try {
      await setLine(tx, actor, lineId, "matched", { type, id: target.id });
    } catch (e) {
      const err = e as { code?: string; cause?: { code?: string } };
      if (err.code === "23505" || err.cause?.code === "23505")
        throw new AppError("CONFLICT", "That record is already matched to another bank line.");
      throw e;
    }
  });
}

const recordInput = z.object({
  as: z.enum(["income", "expense"]),
  description: z.string().trim().min(2, "Add a short description").max(200),
  categoryId: optionalUuid,
  contactId: optionalUuid,
});

/** Records a line as new income or a new expense, linked to the line. */
export async function recordBankLine(
  db: Db,
  actor: Actor,
  orgId: string,
  lineId: string,
  input: unknown,
): Promise<{ id: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "finance.payment.post");
    const line = await loadLine(tx, orgId, lineId);
    if (line.status !== "new")
      throw new AppError("CONFLICT", "This line has already been dealt with.");
    const data = parseInput(recordInput, input);
    if ((data.as === "income") !== line.amountMinor > 0n)
      throw new AppError("VALIDATION", "Money in is income; money out is an expense.");
    const currency = await currencyOf(tx, orgId);
    const size = line.amountMinor < 0n ? -line.amountMinor : line.amountMinor;
    const { id } = await insertEntry(tx, actor, orgId, data.as, {
      entryDate: line.lineDate,
      amount: money(size, currency),
      description: data.description,
      categoryId: data.categoryId,
      contactId: data.contactId,
      reference: "Bank statement",
    });
    await setLine(tx, actor, lineId, "recorded", { type: "finance_entry", id });
    return { id };
  });
}

/** Money in for an unpaid invoice: records the payment and links it to the line. */
export async function payInvoiceFromBankLine(
  db: Db,
  actor: Actor,
  orgId: string,
  lineId: string,
  invoiceId: string,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const line = await loadLine(tx, orgId, lineId);
    if (line.status !== "new")
      throw new AppError("CONFLICT", "This line has already been dealt with.");
    if (line.amountMinor <= 0n)
      throw new AppError("VALIDATION", "Only money coming in can pay an invoice.");
    const currency = await currencyOf(tx, orgId);
    const { id } = await insertPayment(tx, actor, orgId, invoiceId, {
      paymentDate: line.lineDate,
      amount: money(line.amountMinor, currency),
      method: "bank_transfer",
      reference: line.description.slice(0, 60),
    });
    await setLine(tx, actor, lineId, "recorded", { type: "invoice_payment", id });
  });
}

/** Ignore a line (a transfer between your own accounts, for example). */
export async function ignoreBankLine(db: Db, actor: Actor, orgId: string, lineId: string) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "finance.payment.post");
    const line = await loadLine(tx, orgId, lineId);
    if (line.status !== "new")
      throw new AppError("CONFLICT", "This line has already been dealt with.");
    await setLine(tx, actor, lineId, "ignored", null);
  });
}

/** Puts a line back to "to do". A record made from it stays; it's only unlinked. */
export async function undoBankLine(db: Db, actor: Actor, orgId: string, lineId: string) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "finance.payment.post");
    await loadLine(tx, orgId, lineId);
    await setLine(tx, actor, lineId, "new", null);
  });
}

/** Confirms every suggested match to a record already in the app (not new payments). */
export async function confirmBankSuggestions(
  db: Db,
  actor: Actor,
  orgId: string,
  importId: string,
): Promise<{ matched: number }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "finance.payment.post");
    await loadImport(tx, orgId, importId);
    const lines = await tx
      .select()
      .from(bankLines)
      .where(and(eq(bankLines.importId, importId), eq(bankLines.status, "new")))
      .for("update");
    const suggestions = await suggest(tx, orgId, lines);
    let matched = 0;
    for (const [lineId, s] of suggestions) {
      if (s.kind === "invoice") continue;
      await setLine(tx, actor, lineId, "matched", {
        type: s.kind === "payment" ? "invoice_payment" : "finance_entry",
        id: s.id,
      });
      matched++;
    }
    await audit(tx, actor, orgId, "bank.suggestions_confirmed", importId, { matched });
    return { matched };
  });
}
