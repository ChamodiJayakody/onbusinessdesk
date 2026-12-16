import {
  auditEvents,
  leaveRequests,
  organizations,
  users,
  withTenant,
  type Db,
  type Tx,
} from "@obd/db";
import {
  addDays,
  dateIn,
  daysBetween,
  displayName,
  HALF_DAYS,
  isLimitedLeaveType,
  LEAVE_TYPES,
  leaveDatesProblem,
  leaveDays,
  LIMITED_LEAVE_TYPES,
  readAllowances,
  WORK_WEEKS,
  type HalfDay,
  type LeaveAllowances,
  type LeaveStatus,
  type LeaveType,
  type LimitedLeaveType,
  type WorkWeek,
} from "@obd/domain";
import { and, asc, desc, eq, gte, inArray, lte, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { loadMember } from "./authorization";
import { AppError } from "./errors";
import { optionalText, parseInput } from "./input";
import { scopeOf } from "./invoices";
import type { Actor } from "./organizations";
import { closedDaysBetween, holidaysBetween, leaveApproverOf, leaveReportsOf } from "./people";
import { membersWith, nameOf, notify } from "./notifications";
import type { Person } from "./tasks";

/**
 * Leave requests (People & HR):
 *  - everyone in the business may ask for their own leave and sees who is off (approved leave)
 *  - people with `hr.leave.manage` (Owners and Admins, or anyone the Owner gives it to) see every
 *    request, approve or decline them, and set the yearly allowances and the working week
 *  - a person's manager (Staff directory), or their department's manager when they have none,
 *    sees and decides that person's requests
 * Only those approvers see the kind of leave and the reason on someone else's request. Holidays the
 * business closes on don't use up leave.
 */

const NOT_FOUND = () => new AppError("NOT_FOUND", "Leave request not found.");
const FORBIDDEN = () => new AppError("FORBIDDEN", "You don't have permission to do that.");

async function rights(tx: Tx, actor: Actor, orgId: string) {
  // anyone in the business may ask for leave and see their own, whatever their role (a custom
  // role with nothing about the team still gets leave); approving needs HR or being the manager
  if (!(await loadMember(tx, actor, orgId))) throw FORBIDDEN();
  const manage = await scopeOf(tx, actor, orgId, "hr.leave.manage");
  const reports = await leaveReportsOf(tx, orgId, actor.userId);
  return { canManage: manage === "ALL", reports };
}
type Rights = Awaited<ReturnType<typeof rights>>;
const approves = (r: Rights, userId: string) => r.canManage || r.reports.has(userId);

async function orgLeave(tx: Tx, orgId: string) {
  const [org] = await tx
    .select({
      tz: organizations.timezone,
      allowances: organizations.leaveAllowances,
      workWeek: organizations.workWeek,
    })
    .from(organizations)
    .where(eq(organizations.id, orgId));
  return {
    today: dateIn(new Date(), org?.tz ?? "Asia/Colombo"),
    allowances: readAllowances(org?.allowances),
    workWeek: (org?.workWeek ?? "mon_fri") as WorkWeek,
  };
}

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
    entityType: "leave_request",
    entityId: id,
    data,
  });
}

// ---------- reading ----------

export type LeaveRequestRow = {
  id: string;
  person: Person;
  /** Null when you may not see the kind (someone else's leave, and you don't manage leave). */
  type: LeaveType | null;
  startDate: string;
  endDate: string;
  halfDay: HalfDay | null;
  days: number;
  reason: string | null;
  status: LeaveStatus;
  decidedBy: string | null;
  decisionNote: string | null;
  createdAt: Date;
  canCancel: boolean;
  canDecide: boolean;
};

export type LeaveBalance = {
  type: LimitedLeaveType;
  allowance: number;
  used: number;
  pending: number;
  left: number;
};

export type LeavePage = {
  today: string;
  year: number;
  workWeek: WorkWeek;
  allowances: LeaveAllowances;
  balances: LeaveBalance[];
  mine: LeaveRequestRow[];
  /** Requests waiting for a decision (managers only, else empty). */
  toApprove: LeaveRequestRow[];
  /** Approved leave from today on, for everyone. */
  upcoming: LeaveRequestRow[];
  /** Everyone's leave this year (HR), or your team's (managers), else empty. */
  all: LeaveRequestRow[];
  /** Holidays the business closes on, from today to the end of next year. */
  closedDays: string[];
  /** Who approves your requests (your manager), or null when HR does. */
  approver: Person | null;
  /** You decide leave for some people (HR or a manager). */
  canDecide: boolean;
  canManage: boolean;
};

const pageInput = z.object({ year: z.coerce.number().int().min(2000).max(2100).optional() });

const decider = sql<
  string | null
>`(select coalesce(nullif(trim(d.full_name), ''), split_part(d.email, '@', 1)) from ${users} d where d.id = ${leaveRequests.decidedBy})`;

const rowColumns = {
  id: leaveRequests.id,
  userId: leaveRequests.userId,
  fullName: users.fullName,
  email: users.email,
  type: leaveRequests.type,
  startDate: leaveRequests.startDate,
  endDate: leaveRequests.endDate,
  halfDay: leaveRequests.halfDay,
  halfDays: leaveRequests.halfDays,
  reason: leaveRequests.reason,
  status: leaveRequests.status,
  decidedBy: decider,
  decisionNote: leaveRequests.decisionNote,
  createdAt: leaveRequests.createdAt,
};
type Row = {
  id: string;
  userId: string;
  fullName: string | null;
  email: string;
  type: string;
  startDate: string;
  endDate: string;
  halfDay: string | null;
  halfDays: number;
  reason: string | null;
  status: string;
  decidedBy: string | null;
  decisionNote: string | null;
  createdAt: Date;
};

function toRow(r: Row, actor: Actor, rt: Rights, today: string): LeaveRequestRow {
  const mine = r.userId === actor.userId;
  const canManage = rt.canManage;
  const seeDetail = mine || approves(rt, r.userId);
  const status = r.status as LeaveStatus;
  return {
    id: r.id,
    person: { userId: r.userId, name: displayName(r.fullName, r.email) },
    type: seeDetail ? (r.type as LeaveType) : null,
    startDate: r.startDate,
    endDate: r.endDate,
    halfDay: (r.halfDay as HalfDay | null) ?? null,
    days: r.halfDays / 2,
    reason: seeDetail ? r.reason : null,
    status,
    decidedBy: r.decidedBy,
    decisionNote: seeDetail ? r.decisionNote : null,
    createdAt: r.createdAt,
    // your own request, while it is waiting or hasn't started yet
    canCancel:
      (mine || canManage) &&
      (status === "pending" || (status === "approved" && r.startDate > today)),
    canDecide: approves(rt, r.userId) && status === "pending",
  };
}

/** Everything the Leave page shows for one person. */
export async function getLeave(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown = {},
): Promise<LeavePage> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const rt = await rights(tx, actor, orgId);
    const { canManage } = rt;
    const team = [...rt.reports];
    const decides = canManage || team.length > 0;
    const q = parseInput(pageInput, input ?? {});
    const { today, allowances, workWeek } = await orgLeave(tx, orgId);
    const year = q.year ?? Number(today.slice(0, 4));
    const from = `${year}-01-01`;
    const to = `${year}-12-31`;
    const base = tx
      .select(rowColumns)
      .from(leaveRequests)
      .innerJoin(users, eq(users.id, leaveRequests.userId))
      .$dynamic();
    const map = (rows: Row[]) => rows.map((r) => toRow(r, actor, rt, today));
    const whose = canManage ? undefined : inArray(leaveRequests.userId, team);

    const mine = map(
      await base
        .where(
          and(
            eq(leaveRequests.orgId, orgId),
            eq(leaveRequests.userId, actor.userId),
            gte(leaveRequests.endDate, from),
            lte(leaveRequests.startDate, to),
          ),
        )
        .orderBy(desc(leaveRequests.startDate)),
    );
    const upcoming = map(
      await tx
        .select(rowColumns)
        .from(leaveRequests)
        .innerJoin(users, eq(users.id, leaveRequests.userId))
        .where(
          and(
            eq(leaveRequests.orgId, orgId),
            eq(leaveRequests.status, "approved"),
            gte(leaveRequests.endDate, today),
          ),
        )
        .orderBy(asc(leaveRequests.startDate))
        .limit(50),
    );
    const toApprove = decides
      ? map(
          await tx
            .select(rowColumns)
            .from(leaveRequests)
            .innerJoin(users, eq(users.id, leaveRequests.userId))
            .where(and(eq(leaveRequests.orgId, orgId), eq(leaveRequests.status, "pending"), whose))
            .orderBy(asc(leaveRequests.startDate)),
        )
      : [];
    const all = decides
      ? map(
          await tx
            .select(rowColumns)
            .from(leaveRequests)
            .innerJoin(users, eq(users.id, leaveRequests.userId))
            .where(
              and(
                eq(leaveRequests.orgId, orgId),
                gte(leaveRequests.endDate, from),
                lte(leaveRequests.startDate, to),
                whose,
              ),
            )
            .orderBy(desc(leaveRequests.startDate))
            .limit(1000),
        )
      : [];

    const balances = LIMITED_LEAVE_TYPES.map((type) => {
      const of = (status: LeaveStatus) =>
        mine
          .filter(
            (r) => r.type === type && r.status === status && r.startDate.startsWith(`${year}`),
          )
          .reduce((s, r) => s + r.days, 0);
      const used = of("approved");
      return {
        type,
        allowance: allowances[type],
        used,
        pending: of("pending"),
        left: allowances[type] - used,
      };
    });

    return {
      today,
      year,
      workWeek,
      allowances,
      balances,
      mine,
      toApprove,
      upcoming,
      all,
      closedDays: [
        ...(await closedDaysBetween(tx, orgId, today, `${Number(today.slice(0, 4)) + 1}-12-31`)),
      ].sort(),
      approver: await leaveApproverOf(tx, orgId, actor.userId),
      canDecide: decides,
      canManage,
    };
  });
}

/**
 * For Home: who is off today, how many requests wait for your decision (null if you decide none),
 * and today's or the next holiday within a week.
 */
export async function leaveAtAGlance(db: Db, actor: Actor, orgId: string) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const rt = await rights(tx, actor, orgId);
    const decides = rt.canManage || rt.reports.size > 0;
    const { today } = await orgLeave(tx, orgId);
    const off = await tx
      .select({ userId: users.id, fullName: users.fullName, email: users.email })
      .from(leaveRequests)
      .innerJoin(users, eq(users.id, leaveRequests.userId))
      .where(
        and(
          eq(leaveRequests.orgId, orgId),
          eq(leaveRequests.status, "approved"),
          lte(leaveRequests.startDate, today),
          gte(leaveRequests.endDate, today),
        ),
      );
    const [waiting] = decides
      ? await tx
          .select({ n: sql<number>`count(*)::int` })
          .from(leaveRequests)
          .where(
            and(
              eq(leaveRequests.orgId, orgId),
              eq(leaveRequests.status, "pending"),
              rt.canManage ? undefined : inArray(leaveRequests.userId, [...rt.reports]),
            ),
          )
      : [{ n: 0 }];
    const [next] = await holidaysBetween(tx, orgId, today, addDays(today, 7));
    return {
      offToday: off.map((p) => ({ userId: p.userId, name: displayName(p.fullName, p.email) })),
      toApprove: decides ? (waiting?.n ?? 0) : null,
      holiday: next
        ? { name: next.name, date: next.date, inDays: daysBetween(today, next.date).length - 1 }
        : null,
    };
  });
}

/** Approved leave between two days, for the calendar (no kind or reason, like the team list). */
export async function leaveBetween(tx: Tx, orgId: string, from: string, to: string) {
  const rows = await tx
    .select({
      id: leaveRequests.id,
      userId: leaveRequests.userId,
      fullName: users.fullName,
      email: users.email,
      startDate: leaveRequests.startDate,
      endDate: leaveRequests.endDate,
      halfDay: leaveRequests.halfDay,
    })
    .from(leaveRequests)
    .innerJoin(users, eq(users.id, leaveRequests.userId))
    .where(
      and(
        eq(leaveRequests.orgId, orgId),
        eq(leaveRequests.status, "approved"),
        lte(leaveRequests.startDate, to),
        gte(leaveRequests.endDate, from),
      ),
    )
    .limit(500);
  return rows.map((r) => ({ ...r, name: displayName(r.fullName, r.email) }));
}

// ---------- asking ----------

const requestInput = z.object({
  type: z.enum(LEAVE_TYPES, "Choose the kind of leave"),
  startDate: z.iso.date("Enter the first day"),
  endDate: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.iso.date().optional()),
  halfDay: z.preprocess(
    (v) => (v === "" || v === "full" || v == null ? null : v),
    z.enum(HALF_DAYS).nullable(),
  ),
  reason: optionalText(1000),
});

/** Ask for leave for yourself. It waits for your manager or HR to approve it. */
export async function requestLeave(db: Db, actor: Actor, orgId: string, input: unknown) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await rights(tx, actor, orgId);
    const q = parseInput(requestInput, input);
    const r = {
      startDate: q.startDate,
      endDate: q.halfDay ? q.startDate : (q.endDate ?? q.startDate),
      halfDay: q.halfDay,
    };
    const { allowances, workWeek } = await orgLeave(tx, orgId);
    const closed = await closedDaysBetween(tx, orgId, r.startDate, r.endDate);
    const problem = leaveDatesProblem(r, workWeek, closed);
    if (problem) throw new AppError("VALIDATION", problem);
    const days = leaveDays(r, workWeek, closed);

    const clash = await tx
      .select({ id: leaveRequests.id })
      .from(leaveRequests)
      .where(
        and(
          eq(leaveRequests.orgId, orgId),
          eq(leaveRequests.userId, actor.userId),
          inArray(leaveRequests.status, ["pending", "approved"]),
          lte(leaveRequests.startDate, r.endDate),
          gte(leaveRequests.endDate, r.startDate),
        ),
      )
      .limit(1);
    if (clash.length)
      throw new AppError("VALIDATION", "You already have leave on some of those days.");

    if (isLimitedLeaveType(q.type)) {
      const year = r.startDate.slice(0, 4);
      const [taken] = await tx
        .select({ half: sql<number>`coalesce(sum(${leaveRequests.halfDays}), 0)::int` })
        .from(leaveRequests)
        .where(
          and(
            eq(leaveRequests.orgId, orgId),
            eq(leaveRequests.userId, actor.userId),
            eq(leaveRequests.type, q.type),
            inArray(leaveRequests.status, ["pending", "approved"]),
            gte(leaveRequests.startDate, `${year}-01-01`),
            lte(leaveRequests.startDate, `${year}-12-31`),
          ),
        );
      const left = allowances[q.type] - (taken?.half ?? 0) / 2;
      if (days > left)
        throw new AppError(
          "VALIDATION",
          left <= 0
            ? `You have no ${q.type} leave left for ${year}. Ask for unpaid leave instead.`
            : `That is ${days} days, but you have ${left} ${q.type} days left for ${year} (counting requests still waiting).`,
        );
    }

    const [row] = await tx
      .insert(leaveRequests)
      .values({
        orgId,
        userId: actor.userId,
        type: q.type,
        startDate: r.startDate,
        endDate: r.endDate,
        halfDay: r.halfDay,
        halfDays: Math.round(days * 2),
        reason: q.reason,
      })
      .returning({ id: leaveRequests.id });
    await audit(tx, actor, orgId, "leave.request", row!.id, { type: q.type, days, ...r });
    // the person's manager decides; with no manager, whoever looks after leave (HR)
    const approver = await leaveApproverOf(tx, orgId, actor.userId);
    const to = approver ? [approver.userId] : await membersWith(tx, orgId, "hr.leave.manage");
    await notify(tx, orgId, actor.userId, to, {
      kind: "leave_request",
      title: `${await nameOf(tx, actor.userId)} asked for ${q.type} leave`,
      body: `${days} day${days === 1 ? "" : "s"}, ${r.startDate === r.endDate ? r.startDate : `${r.startDate} to ${r.endDate}`}${q.reason ? `: ${q.reason}` : ""}`,
      href: "/dashboard/leave",
    });
    return { id: row!.id, days };
  });
}

async function loadRequest(tx: Tx, orgId: string, id: string) {
  if (!z.uuid().safeParse(id).success) throw NOT_FOUND();
  const [row] = await tx
    .select()
    .from(leaveRequests)
    .where(and(eq(leaveRequests.orgId, orgId), eq(leaveRequests.id, id)));
  if (!row) throw NOT_FOUND();
  return row;
}

/** Take back a request that is waiting, or approved leave that hasn't started yet. */
export async function cancelLeave(db: Db, actor: Actor, orgId: string, id: string) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { canManage } = await rights(tx, actor, orgId);
    const row = await loadRequest(tx, orgId, id);
    if (row.userId !== actor.userId && !canManage) throw NOT_FOUND();
    const { today } = await orgLeave(tx, orgId);
    if (!(row.status === "pending" || (row.status === "approved" && row.startDate > today)))
      throw new AppError(
        "VALIDATION",
        "Only waiting requests or leave that hasn't started can be cancelled.",
      );
    await tx
      .update(leaveRequests)
      .set({ status: "cancelled", updatedAt: new Date() })
      .where(eq(leaveRequests.id, row.id));
    await audit(tx, actor, orgId, "leave.cancel", row.id, { was: row.status });
  });
}

const decideInput = z.object({
  decision: z.enum(["approve", "decline"], "Choose approve or decline"),
  note: optionalText(500),
});

/** Approve or decline a waiting request (HR, or the person's manager). */
export async function decideLeave(db: Db, actor: Actor, orgId: string, id: string, input: unknown) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const rt = await rights(tx, actor, orgId);
    if (!rt.canManage && rt.reports.size === 0) throw FORBIDDEN();
    const q = parseInput(decideInput, input);
    const row = await loadRequest(tx, orgId, id);
    if (!approves(rt, row.userId)) throw NOT_FOUND();
    if (row.status !== "pending")
      throw new AppError("VALIDATION", "This request has already been decided.");
    if (q.decision === "approve") {
      const clash = await tx
        .select({ id: leaveRequests.id })
        .from(leaveRequests)
        .where(
          and(
            eq(leaveRequests.orgId, orgId),
            eq(leaveRequests.userId, row.userId),
            eq(leaveRequests.status, "approved"),
            ne(leaveRequests.id, row.id),
            lte(leaveRequests.startDate, row.endDate),
            gte(leaveRequests.endDate, row.startDate),
          ),
        )
        .limit(1);
      if (clash.length)
        throw new AppError("VALIDATION", "This person already has approved leave on those days.");
    }
    await tx
      .update(leaveRequests)
      .set({
        status: q.decision === "approve" ? "approved" : "declined",
        decidedBy: actor.userId,
        decidedAt: new Date(),
        decisionNote: q.note,
        updatedAt: new Date(),
      })
      .where(eq(leaveRequests.id, row.id));
    await audit(tx, actor, orgId, `leave.${q.decision}`, row.id, { note: q.note });
    await notify(tx, orgId, actor.userId, [row.userId], {
      kind: "leave_decided",
      title: `Your ${row.type} leave was ${q.decision === "approve" ? "approved" : "declined"}`,
      body: `${row.startDate === row.endDate ? row.startDate : `${row.startDate} to ${row.endDate}`}${q.note ? `. ${await nameOf(tx, actor.userId)}: ${q.note}` : ""}`,
      href: "/dashboard/leave",
    });
  });
}

// ---------- settings ----------

const settingsInput = z.object({
  annual: z.coerce.number("Enter a number of days").min(0).max(365),
  casual: z.coerce.number("Enter a number of days").min(0).max(365),
  sick: z.coerce.number("Enter a number of days").min(0).max(365),
  workWeek: z.enum(WORK_WEEKS, "Choose the working week"),
});

/** The yearly allowances and which days are working days (HR). */
export async function updateLeaveSettings(db: Db, actor: Actor, orgId: string, input: unknown) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { canManage } = await rights(tx, actor, orgId);
    if (!canManage) throw FORBIDDEN();
    const q = parseInput(settingsInput, input);
    const half = (n: number) => Math.round(n * 2) / 2; // whole or half days
    const allowances = { annual: half(q.annual), casual: half(q.casual), sick: half(q.sick) };
    await tx
      .update(organizations)
      .set({ leaveAllowances: allowances, workWeek: q.workWeek, updatedAt: new Date() })
      .where(eq(organizations.id, orgId));
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "leave.settings",
      entityType: "organization",
      entityId: orgId,
      data: { ...allowances, workWeek: q.workWeek },
    });
  });
}
