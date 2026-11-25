import {
  contacts,
  financeCategories,
  financeEntries,
  invoicePayments,
  invoices,
  organizations,
  projects,
  withTenant,
  type Db,
} from "@obd/db";
import { isInvoiceOverdue, Money, type InvoiceStatus } from "@obd/domain";
import { and, asc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { authorize } from "./authorization";
import { parseInput } from "./input";
import type { Actor } from "./organizations";

/**
 * The finance overview (Blueprint FIN-05) for one month.
 *  - Money in  = invoice payments received (not reversed) + other income records.
 *  - Money out = expense records.
 *  - What clients owe and what is overdue are as of `today`, whatever month is shown.
 * Only amounts in the business's base currency are counted. Deleted records never count.
 */

export type MonthFlow = { month: string; moneyIn: string; moneyOut: string };
export type OverdueInvoice = {
  id: string;
  number: string;
  contactName: string;
  dueDate: string;
  daysOverdue: number;
  balance: string;
};
export type ProjectProfit = {
  id: string;
  name: string;
  archived: boolean;
  moneyIn: string;
  moneyOut: string;
  profit: string;
};

export type FinanceDashboard = {
  currency: string;
  month: string;
  paymentsIn: string;
  otherIncome: string;
  moneyIn: string;
  moneyOut: string;
  net: string; // money in − money out, can be negative
  owed: string;
  overdue: string;
  overdueCount: number;
  overdueInvoices: OverdueInvoice[]; // the 10 most overdue
  expensesByCategory: { name: string; total: string }[];
  trend: MonthFlow[]; // the 6 months ending with `month`, oldest first
  projects: ProjectProfit[]; // all time, projects with any money, best first
};

const MONTH = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose a month like 2026-11");
const input = z.object({ month: MONTH, today: z.iso.date() });

/** "2026-11" ± n months */
export function shiftMonthKey(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
const firstDay = (month: string) => `${month}-01`;
const lastDay = (month: string) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
/** Whole days from `a` to `b` ("YYYY-MM-DD"). */
export const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

const sumText = (col: Parameters<typeof sql>[1]) => sql<string>`coalesce(sum(${col}), 0)::text`;

export async function getFinanceDashboard(
  db: Db,
  actor: Actor,
  orgId: string,
  opts: unknown,
): Promise<FinanceDashboard> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "finance.dashboard.read");
    const { month, today } = parseInput(input, opts);
    const [org] = await tx
      .select({ currency: organizations.baseCurrency })
      .from(organizations)
      .where(eq(organizations.id, orgId));
    const currency = org?.currency ?? "LKR";
    const money = (minor: bigint) => Money.of(minor, currency).toDecimalString();

    const trendFrom = firstDay(shiftMonthKey(month, -5));
    const trendTo = lastDay(month);

    // ---- money in and out per month (6 months) ----
    const paymentMonth = sql<string>`to_char(${invoicePayments.paymentDate}, 'YYYY-MM')`;
    const entryMonth = sql<string>`to_char(${financeEntries.entryDate}, 'YYYY-MM')`;
    const [paymentRows, entryRows] = await Promise.all([
      tx
        .select({ month: paymentMonth, total: sumText(invoicePayments.amountMinor) })
        .from(invoicePayments)
        .where(
          and(
            eq(invoicePayments.orgId, orgId),
            eq(invoicePayments.currency, currency),
            isNull(invoicePayments.reversedAt),
            gte(invoicePayments.paymentDate, trendFrom),
            lte(invoicePayments.paymentDate, trendTo),
          ),
        )
        .groupBy(paymentMonth),
      tx
        .select({
          month: entryMonth,
          kind: financeEntries.kind,
          total: sumText(financeEntries.amountMinor),
        })
        .from(financeEntries)
        .where(
          and(
            eq(financeEntries.orgId, orgId),
            eq(financeEntries.currency, currency),
            isNull(financeEntries.deletedAt),
            gte(financeEntries.entryDate, trendFrom),
            lte(financeEntries.entryDate, trendTo),
          ),
        )
        .groupBy(entryMonth, financeEntries.kind),
    ]);
    const months = Array.from({ length: 6 }, (_, i) => shiftMonthKey(month, i - 5));
    const flows = new Map(months.map((m) => [m, { payments: 0n, income: 0n, expense: 0n }]));
    for (const r of paymentRows) flows.get(r.month)!.payments += BigInt(r.total);
    for (const r of entryRows) {
      const f = flows.get(r.month)!;
      if (r.kind === "income") f.income += BigInt(r.total);
      else f.expense += BigInt(r.total);
    }
    const thisMonth = flows.get(month)!;
    const moneyIn = thisMonth.payments + thisMonth.income;

    // ---- what clients owe, as of today ----
    const unpaid = await tx
      .select({
        id: invoices.id,
        number: invoices.number,
        status: invoices.status,
        contactName: contacts.name,
        dueDate: invoices.dueDate,
        totalMinor: invoices.totalMinor,
        paidMinor: invoices.paidMinor,
      })
      .from(invoices)
      .innerJoin(contacts, eq(contacts.id, invoices.contactId))
      .where(
        and(
          eq(invoices.orgId, orgId),
          eq(invoices.currency, currency),
          inArray(invoices.status, ["issued", "partly_paid"]),
        ),
      )
      .orderBy(asc(invoices.dueDate), asc(invoices.number));
    let owed = 0n;
    let overdue = 0n;
    const overdueList: OverdueInvoice[] = [];
    for (const i of unpaid) {
      const balance = i.totalMinor - i.paidMinor;
      owed += balance;
      if (isInvoiceOverdue(i.status as InvoiceStatus, i.dueDate, today)) {
        overdue += balance;
        overdueList.push({
          id: i.id,
          number: i.number!,
          contactName: i.contactName,
          dueDate: i.dueDate,
          daysOverdue: daysBetween(i.dueDate, today),
          balance: money(balance),
        });
      }
    }

    // ---- expenses by category, this month ----
    const byCategory = await tx
      .select({ name: financeCategories.name, total: sumText(financeEntries.amountMinor) })
      .from(financeEntries)
      .leftJoin(financeCategories, eq(financeCategories.id, financeEntries.categoryId))
      .where(
        and(
          eq(financeEntries.orgId, orgId),
          eq(financeEntries.kind, "expense"),
          eq(financeEntries.currency, currency),
          isNull(financeEntries.deletedAt),
          gte(financeEntries.entryDate, firstDay(month)),
          lte(financeEntries.entryDate, lastDay(month)),
        ),
      )
      .groupBy(financeCategories.name);

    // ---- profit by project, all time ----
    const [projectPayments, projectEntries, projectRows] = await Promise.all([
      tx
        .select({ projectId: invoices.projectId, total: sumText(invoicePayments.amountMinor) })
        .from(invoicePayments)
        .innerJoin(invoices, eq(invoices.id, invoicePayments.invoiceId))
        .where(
          and(
            eq(invoicePayments.orgId, orgId),
            eq(invoicePayments.currency, currency),
            isNull(invoicePayments.reversedAt),
            sql`${invoices.projectId} is not null`,
          ),
        )
        .groupBy(invoices.projectId),
      tx
        .select({
          projectId: financeEntries.projectId,
          kind: financeEntries.kind,
          total: sumText(financeEntries.amountMinor),
        })
        .from(financeEntries)
        .where(
          and(
            eq(financeEntries.orgId, orgId),
            eq(financeEntries.currency, currency),
            isNull(financeEntries.deletedAt),
            sql`${financeEntries.projectId} is not null`,
          ),
        )
        .groupBy(financeEntries.projectId, financeEntries.kind),
      tx
        .select({ id: projects.id, name: projects.name, status: projects.status })
        .from(projects)
        .where(eq(projects.orgId, orgId)),
    ]);
    const perProject = new Map<string, { in: bigint; out: bigint }>();
    const bump = (id: string, key: "in" | "out", amount: bigint) => {
      const p = perProject.get(id) ?? { in: 0n, out: 0n };
      p[key] += amount;
      perProject.set(id, p);
    };
    for (const r of projectPayments) bump(r.projectId!, "in", BigInt(r.total));
    for (const r of projectEntries)
      bump(r.projectId!, r.kind === "income" ? "in" : "out", BigInt(r.total));
    const projectList = projectRows
      .filter((p) => perProject.has(p.id))
      .map((p) => {
        const m = perProject.get(p.id)!;
        return { p, m, profit: m.in - m.out };
      })
      .sort((a, b) =>
        a.profit === b.profit ? a.p.name.localeCompare(b.p.name) : a.profit > b.profit ? -1 : 1,
      )
      .map(({ p, m, profit }) => ({
        id: p.id,
        name: p.name,
        archived: p.status === "archived",
        moneyIn: money(m.in),
        moneyOut: money(m.out),
        profit: money(profit),
      }));

    return {
      currency,
      month,
      paymentsIn: money(thisMonth.payments),
      otherIncome: money(thisMonth.income),
      moneyIn: money(moneyIn),
      moneyOut: money(thisMonth.expense),
      net: money(moneyIn - thisMonth.expense),
      owed: money(owed),
      overdue: money(overdue),
      overdueCount: overdueList.length,
      overdueInvoices: overdueList.slice(0, 10),
      expensesByCategory: byCategory
        .map((c) => ({ name: c.name ?? "No category", minor: BigInt(c.total) }))
        .sort((a, b) =>
          a.minor === b.minor ? a.name.localeCompare(b.name) : a.minor > b.minor ? -1 : 1,
        )
        .map((c) => ({ name: c.name, total: money(c.minor) })),
      trend: months.map((m) => {
        const f = flows.get(m)!;
        return { month: m, moneyIn: money(f.payments + f.income), moneyOut: money(f.expense) };
      }),
      projects: projectList,
    };
  });
}
