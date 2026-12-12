import {
  auditEvents,
  contacts,
  financeCategories,
  files,
  financeEntries,
  organizations,
  projectMembers,
  projects,
  withTenant,
  type Db,
  type Tx,
} from "@obd/db";
import { Money, MoneyError, resolveScope, type PermissionKey } from "@obd/domain";
import { and, asc, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { authorize, AUTHZ_OPTIONS, loadMember } from "./authorization";
import { AppError } from "./errors";
import { isUuid, optionalText, optionalUuid, parseInput } from "./input";
import type { Actor } from "./organizations";

export type EntryKind = "income" | "expense";
export const ENTRY_KINDS = ["income", "expense"] as const;

const FORBIDDEN = () => new AppError("FORBIDDEN", "You don't have permission to do that.");
const perm = (kind: EntryKind, action: "read" | "create" | "update" | "delete") =>
  `finance.${kind}.${action}` as PermissionKey;
const kindLabel = (kind: EntryKind) => (kind === "income" ? "Income" : "Expense");

// ---------- categories ----------

export type Category = { id: string; kind: string; name: string; archived: boolean };

/** Categories of one kind. Readable by anyone who can read that kind of record. */
export async function listCategories(
  db: Db,
  actor: Actor,
  orgId: string,
  kind: EntryKind,
  opts: { includeArchived?: boolean } = {},
): Promise<Category[]> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, perm(kind, "read"));
    const rows = await tx
      .select({
        id: financeCategories.id,
        kind: financeCategories.kind,
        name: financeCategories.name,
        archivedAt: financeCategories.archivedAt,
      })
      .from(financeCategories)
      .where(
        and(
          eq(financeCategories.orgId, orgId),
          eq(financeCategories.kind, kind),
          opts.includeArchived ? undefined : isNull(financeCategories.archivedAt),
        ),
      )
      .orderBy(asc(financeCategories.name));
    return rows.map(({ archivedAt, ...c }) => ({ ...c, archived: archivedAt !== null }));
  });
}

const categoryName = z
  .string()
  .trim()
  .min(2, "Category name is too short")
  .max(60, "Category name is too long");

export async function createCategory(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
): Promise<{ id: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "finance.category.manage");
    const data = parseInput(z.object({ kind: z.enum(ENTRY_KINDS), name: categoryName }), input);
    const [row] = await tx
      .insert(financeCategories)
      .values({ orgId, ...data })
      .onConflictDoNothing()
      .returning({ id: financeCategories.id });
    if (!row) throw new AppError("CONFLICT", "A category with that name already exists.");
    await audit(tx, actor, orgId, "finance.category_created", "finance_category", row.id, data);
    return row;
  });
}

export async function renameCategory(
  db: Db,
  actor: Actor,
  orgId: string,
  categoryId: string,
  name: unknown,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "finance.category.manage");
    const newName = parseInput(categoryName, name);
    const found = await findCategory(tx, orgId, categoryId);
    const [dupe] = await tx
      .select({ id: financeCategories.id })
      .from(financeCategories)
      .where(
        and(
          eq(financeCategories.orgId, orgId),
          eq(financeCategories.kind, found.kind),
          sql`lower(${financeCategories.name}) = lower(${newName})`,
        ),
      )
      .limit(1);
    if (dupe && dupe.id !== categoryId)
      throw new AppError("CONFLICT", "A category with that name already exists.");
    await tx
      .update(financeCategories)
      .set({ name: newName })
      .where(eq(financeCategories.id, categoryId));
    await audit(tx, actor, orgId, "finance.category_renamed", "finance_category", categoryId, {
      from: found.name,
      to: newName,
    });
  });
}

/** Archived categories disappear from the pick list but stay on the records that use them. */
export async function setCategoryArchived(
  db: Db,
  actor: Actor,
  orgId: string,
  categoryId: string,
  archived: boolean,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "finance.category.manage");
    const found = await findCategory(tx, orgId, categoryId);
    if ((found.archivedAt !== null) === archived) return;
    await tx
      .update(financeCategories)
      .set({ archivedAt: archived ? new Date() : null })
      .where(eq(financeCategories.id, categoryId));
    await audit(
      tx,
      actor,
      orgId,
      archived ? "finance.category_archived" : "finance.category_restored",
      "finance_category",
      categoryId,
      { name: found.name },
    );
  });
}

async function findCategory(tx: Tx, orgId: string, categoryId: string) {
  const [c] = isUuid(categoryId)
    ? await tx
        .select()
        .from(financeCategories)
        .where(and(eq(financeCategories.id, categoryId), eq(financeCategories.orgId, orgId)))
        .limit(1)
    : [];
  if (!c) throw new AppError("NOT_FOUND", "Category not found.");
  return c;
}

// ---------- money records ----------

export const entryInput = z.object({
  entryDate: z.iso.date("Enter a valid date"),
  amount: z.string().trim().min(1, "Enter an amount"),
  description: z
    .string()
    .trim()
    .min(2, "Add a short description")
    .max(200, "Description is too long"),
  categoryId: optionalUuid,
  contactId: optionalUuid,
  projectId: optionalUuid,
  reference: optionalText(60),
});

/** Parses "1,250.50" into cents of the business's currency. Must be more than zero. */
function parseAmount(amount: string, currency: string): Money {
  try {
    const money = Money.parse(amount.replace(/,/g, ""), currency);
    if (money.isNegative() || money.isZero()) throw new MoneyError("not positive");
    return money;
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

async function baseCurrency(tx: Tx, orgId: string) {
  const [org] = await tx
    .select({ currency: organizations.baseCurrency })
    .from(organizations)
    .where(eq(organizations.id, orgId));
  return org?.currency ?? "LKR";
}

async function myProjectIds(tx: Tx, orgId: string, userId: string) {
  const rows = await tx
    .select({ id: projectMembers.projectId })
    .from(projectMembers)
    .where(and(eq(projectMembers.orgId, orgId), eq(projectMembers.userId, userId)));
  return rows.map((r) => r.id);
}

/**
 * Checks the links a record points to: the category must be an active one of the same kind,
 * and the contact and project must belong to this business (foreign keys ignore tenants).
 * With PROJ scope the record must be on one of the person's own projects.
 */
async function checkLinks(
  tx: Tx,
  actor: Actor,
  orgId: string,
  kind: EntryKind,
  scope: "ALL" | "PROJ" | "OWN" | "LINKED",
  data: { categoryId: string | null; contactId: string | null; projectId: string | null },
  keepCategoryId?: string | null,
) {
  if (data.categoryId) {
    const [c] = await tx
      .select({ kind: financeCategories.kind, archivedAt: financeCategories.archivedAt })
      .from(financeCategories)
      .where(and(eq(financeCategories.id, data.categoryId), eq(financeCategories.orgId, orgId)));
    const keepingOld = data.categoryId === keepCategoryId;
    if (!c || c.kind !== kind || (c.archivedAt && !keepingOld)) {
      throw new AppError("VALIDATION", "Choose a category from the list.");
    }
  }
  if (data.contactId) {
    const [c] = await tx
      .select({ id: contacts.id })
      .from(contacts)
      .where(and(eq(contacts.id, data.contactId), eq(contacts.orgId, orgId)));
    if (!c) throw new AppError("VALIDATION", "Choose a contact from your list.");
  }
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
      throw new AppError("FORBIDDEN", "You can only record this on a project you're on.");
    }
  }
}

export async function createEntry(
  db: Db,
  actor: Actor,
  orgId: string,
  kind: EntryKind,
  input: unknown,
): Promise<{ id: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, (tx) =>
    insertEntry(tx, actor, orgId, kind, input),
  );
}

/** createEntry inside a transaction that's already open (bank import uses it). */
export async function insertEntry(
  tx: Tx,
  actor: Actor,
  orgId: string,
  kind: EntryKind,
  input: unknown,
): Promise<{ id: string }> {
  {
    const scope = await authorize(tx, actor, orgId, perm(kind, "create"));
    const data = parseInput(entryInput, input);
    const currency = await baseCurrency(tx, orgId);
    const money = parseAmount(data.amount, currency);
    await checkLinks(tx, actor, orgId, kind, scope, data);

    const { amount: _amount, ...fields } = data;
    const [row] = await tx
      .insert(financeEntries)
      .values({
        orgId,
        kind,
        ...fields,
        amountMinor: money.minor,
        currency,
        createdBy: actor.userId,
      })
      .returning({ id: financeEntries.id });
    await audit(tx, actor, orgId, `finance.${kind}_recorded`, "finance_entry", row!.id, {
      amount: money.toDecimalString(),
      currency,
      entryDate: data.entryDate,
    });
    return { id: row!.id };
  }
}

/** Loads a record the person may see, or "not found". Deleted records count as not found. */
/** Loads a record the person may see, or "not found". Also used by files.ts. */
export async function loadEntry(
  tx: Tx,
  actor: Actor,
  orgId: string,
  kind: EntryKind,
  entryId: string,
) {
  const readScope = await authorize(tx, actor, orgId, perm(kind, "read"));
  const [entry] = isUuid(entryId)
    ? await tx
        .select()
        .from(financeEntries)
        .where(
          and(
            eq(financeEntries.id, entryId),
            eq(financeEntries.orgId, orgId),
            eq(financeEntries.kind, kind),
            isNull(financeEntries.deletedAt),
          ),
        )
        .limit(1)
    : [];
  const notFound = new AppError("NOT_FOUND", `${kindLabel(kind)} not found.`);
  if (!entry) throw notFound;
  if (readScope !== "ALL") {
    const mine = await myProjectIds(tx, orgId, actor.userId);
    if (!entry.projectId || !mine.includes(entry.projectId)) throw notFound;
  }
  return entry;
}

/** Can the person do `action` on this record? OWN = they recorded it. */
async function canOn(
  tx: Tx,
  actor: Actor,
  orgId: string,
  kind: EntryKind,
  action: "update" | "delete",
  entry: { createdBy: string },
) {
  const member = await loadMember(tx, actor, orgId);
  const scope =
    member && resolveScope(member.roleKey, perm(kind, action), member.grants, AUTHZ_OPTIONS);
  if (!scope) return null;
  if (scope === "OWN" && entry.createdBy !== actor.userId) return null;
  return scope;
}

export async function updateEntry(
  db: Db,
  actor: Actor,
  orgId: string,
  kind: EntryKind,
  entryId: string,
  input: unknown,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const entry = await loadEntry(tx, actor, orgId, kind, entryId);
    const scope = await canOn(tx, actor, orgId, kind, "update", entry);
    if (!scope) throw FORBIDDEN();
    const data = parseInput(entryInput, input);
    const money = parseAmount(data.amount, entry.currency);
    // Someone limited to their own projects keeps the record on one of them (OWN works like PROJ here).
    await checkLinks(
      tx,
      actor,
      orgId,
      kind,
      scope === "ALL" ? "ALL" : "PROJ",
      data,
      entry.categoryId,
    );

    const { amount: _amount, ...fields } = data;
    await tx
      .update(financeEntries)
      .set({ ...fields, amountMinor: money.minor, updatedAt: new Date() })
      .where(eq(financeEntries.id, entryId));
    await audit(tx, actor, orgId, `finance.${kind}_updated`, "finance_entry", entryId, {
      amount: {
        from: Money.of(entry.amountMinor, entry.currency).toDecimalString(),
        to: money.toDecimalString(),
      },
      entryDate: { from: entry.entryDate, to: data.entryDate },
    });
  });
}

/** Hides the record (soft delete). The row and its audit history stay in the database. */
export async function deleteEntry(
  db: Db,
  actor: Actor,
  orgId: string,
  kind: EntryKind,
  entryId: string,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const entry = await loadEntry(tx, actor, orgId, kind, entryId);
    if (!(await canOn(tx, actor, orgId, kind, "delete", entry))) throw FORBIDDEN();
    await tx
      .update(financeEntries)
      .set({ deletedAt: new Date(), deletedBy: actor.userId, updatedAt: new Date() })
      .where(eq(financeEntries.id, entryId));
    await audit(tx, actor, orgId, `finance.${kind}_deleted`, "finance_entry", entryId, {
      amount: Money.of(entry.amountMinor, entry.currency).toDecimalString(),
      currency: entry.currency,
      entryDate: entry.entryDate,
      description: entry.description,
    });
  });
}

// ---------- read ----------

export type EntryRow = {
  id: string;
  entryDate: string;
  amount: string; // "1250.50"
  currency: string;
  description: string;
  reference: string | null;
  categoryId: string | null;
  categoryName: string | null;
  contactId: string | null;
  contactName: string | null;
  projectId: string | null;
  projectName: string | null;
  projectColor: string | null;
  /** Receipts and other files attached. */
  fileCount: number;
  canUpdate: boolean;
  canDelete: boolean;
};

export type EntryList = { entries: EntryRow[]; total: string; currency: string };

export const entryFilters = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  categoryId: z.uuid().optional(),
  projectId: z.uuid().optional(),
});

/** Records of one kind, newest first, with the total of what's shown. */
export async function listEntries(
  db: Db,
  actor: Actor,
  orgId: string,
  kind: EntryKind,
  filters: unknown = {},
): Promise<EntryList> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const scope = await authorize(tx, actor, orgId, perm(kind, "read"));
    const f = parseInput(entryFilters, filters);
    const currency = await baseCurrency(tx, orgId);

    const where = [
      eq(financeEntries.orgId, orgId),
      eq(financeEntries.kind, kind),
      isNull(financeEntries.deletedAt),
    ];
    if (f.from) where.push(gte(financeEntries.entryDate, f.from));
    if (f.to) where.push(lte(financeEntries.entryDate, f.to));
    if (f.categoryId) where.push(eq(financeEntries.categoryId, f.categoryId));
    if (f.projectId) where.push(eq(financeEntries.projectId, f.projectId));
    if (scope !== "ALL") {
      const mine = await myProjectIds(tx, orgId, actor.userId);
      if (mine.length === 0) return { entries: [], total: "0.00", currency };
      where.push(inArray(financeEntries.projectId, mine));
    }

    const rows = await tx
      .select({
        id: financeEntries.id,
        entryDate: financeEntries.entryDate,
        amountMinor: financeEntries.amountMinor,
        currency: financeEntries.currency,
        description: financeEntries.description,
        reference: financeEntries.reference,
        createdBy: financeEntries.createdBy,
        categoryId: financeEntries.categoryId,
        categoryName: financeCategories.name,
        contactId: financeEntries.contactId,
        contactName: contacts.name,
        projectId: financeEntries.projectId,
        projectName: projects.name,
        projectColor: projects.color,
        fileCount: sql<number>`(select count(*)::int from ${files} f where f.owner_type = 'finance_entry' and f.owner_id = "finance_entries"."id")`,
      })
      .from(financeEntries)
      .leftJoin(financeCategories, eq(financeCategories.id, financeEntries.categoryId))
      .leftJoin(contacts, eq(contacts.id, financeEntries.contactId))
      .leftJoin(projects, eq(projects.id, financeEntries.projectId))
      .where(and(...where))
      .orderBy(desc(financeEntries.entryDate), desc(financeEntries.createdAt));

    const member = (await loadMember(tx, actor, orgId))!;
    const scopeFor = (action: "update" | "delete") =>
      resolveScope(member.roleKey, perm(kind, action), member.grants, AUTHZ_OPTIONS);
    const allowed = (action: "update" | "delete", createdBy: string) => {
      const s = scopeFor(action);
      return Boolean(s) && (s !== "OWN" || createdBy === actor.userId);
    };

    // Only the business's base currency is used in the pilot, so a plain sum is safe.
    let total = Money.zero(currency);
    const entries = rows.map(({ amountMinor, createdBy, ...r }) => {
      const money = Money.of(amountMinor, r.currency);
      if (r.currency === currency) total = total.plus(money);
      return {
        ...r,
        amount: money.toDecimalString(),
        canUpdate: allowed("update", createdBy),
        canDelete: allowed("delete", createdBy),
      };
    });
    return { entries, total: total.toDecimalString(), currency };
  });
}

export async function getEntry(
  db: Db,
  actor: Actor,
  orgId: string,
  kind: EntryKind,
  entryId: string,
): Promise<EntryRow> {
  const { entries } = await listEntries(db, actor, orgId, kind);
  const found = entries.find((e) => e.id === entryId);
  if (!found) throw new AppError("NOT_FOUND", `${kindLabel(kind)} not found.`);
  return found;
}

// ---------- helpers ----------

async function audit(
  tx: Tx,
  actor: Actor,
  orgId: string,
  action: string,
  entityType: string,
  entityId: string,
  data: Record<string, unknown>,
) {
  await tx.insert(auditEvents).values({
    orgId,
    actorType: "user",
    actorUserId: actor.userId,
    action,
    entityType,
    entityId,
    data,
  });
}
