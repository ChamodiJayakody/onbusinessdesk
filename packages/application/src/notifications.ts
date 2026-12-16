import {
  customRoles,
  followUps,
  invoices,
  items,
  memberPermissionGrants,
  memberships,
  notifications,
  orgDailyRuns,
  taskAssignees,
  tasks,
  users,
  withTenant,
  type Db,
  type Tx,
} from "@obd/db";
import {
  cleanCustomPermissions,
  isPermissionKey,
  isRoleKey,
  resolveScopeIn,
  ROLE_PERMISSIONS,
  type PermissionKey,
} from "@obd/domain";
import { and, desc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { AUTHZ_OPTIONS } from "./authorization";
import type { Actor } from "./organizations";

/**
 * The bell. Things that happen in the business become notifications for the people they concern:
 * a task given to you, a comment on your task, a task ready for your review, leave to approve,
 * your leave decided, your welcome checklist, a deal or follow-up handed to you. Once a day the
 * app also checks for invoices that just went overdue, work due today and stock running low.
 * Nobody is told about their own actions.
 */

export const NOTIFICATION_KINDS = [
  "task_assigned",
  "task_comment",
  "task_review",
  "leave_request",
  "leave_decided",
  "onboarding",
  "deal_assigned",
  "follow_up_assigned",
  "invoice_overdue",
  "due_today",
  "low_stock",
  "chat_group",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/** The id the app's own daily checks act as (no person: nobody is skipped as "the one who did it"). */
export const SYSTEM_USER = "00000000-0000-0000-0000-000000000000";

export type NewNotification = {
  kind: NotificationKind;
  title: string;
  body?: string | null;
  /** Where clicking it goes, e.g. /dashboard/tasks/… */
  href: string;
  /** Set for things the daily checks find, so the same thing is never said twice. */
  dedupeKey?: string;
};

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * Tells these people about something. The person who did it is left out, as are people who
 * aren't active in the business any more. Runs inside the action's own transaction, so a
 * notification only exists if the thing it is about really happened.
 */
export async function notify(
  tx: Tx,
  orgId: string,
  actorUserId: string | null,
  userIds: (string | null | undefined)[],
  n: NewNotification,
): Promise<void> {
  const wanted = [...new Set(userIds.filter((u): u is string => Boolean(u)))].filter(
    (u) => u !== actorUserId,
  );
  if (!wanted.length) return;
  const active = await tx
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(
      and(
        eq(memberships.orgId, orgId),
        inArray(memberships.userId, wanted),
        eq(memberships.status, "active"),
      ),
    );
  if (!active.length) return;
  await tx
    .insert(notifications)
    .values(
      active.map((a) => ({
        orgId,
        userId: a.userId,
        kind: n.kind,
        title: clip(n.title, 200),
        body: n.body ? clip(n.body, 300) : null,
        href: n.href,
        actorUserId: actorUserId === SYSTEM_USER ? null : actorUserId,
        dedupeKey: n.dedupeKey ?? null,
      })),
    )
    .onConflictDoNothing();
}

/** A person's display name for a notification ("Kasun Silva", or their email). */
export async function nameOf(tx: Tx, userId: string): Promise<string> {
  const [u] = await tx
    .select({ name: users.fullName, email: users.email })
    .from(users)
    .where(eq(users.id, userId));
  return u?.name?.trim() || u?.email || "Someone";
}

/**
 * Everyone active in the business whose role (or custom role, or extra permission) gives them
 * this permission for the whole business: who to tell about overdue invoices, low stock, leave.
 */
export async function membersWith(
  tx: Tx,
  orgId: string,
  permission: PermissionKey,
): Promise<string[]> {
  const rows = await tx
    .select({
      userId: memberships.userId,
      roleKey: memberships.roleKey,
      customPermissions: customRoles.permissions,
      grantKeys: sql<
        string[]
      >`coalesce((select array_agg(g.permission_key) from ${memberPermissionGrants} g where g.org_id = ${orgId} and g.user_id = ${memberships.userId}), '{}')`,
    })
    .from(memberships)
    .leftJoin(customRoles, eq(customRoles.id, memberships.customRoleId))
    .where(and(eq(memberships.orgId, orgId), eq(memberships.status, "active")));
  return rows
    .filter((r) => {
      if (!isRoleKey(r.roleKey)) return false;
      const table = r.customPermissions
        ? cleanCustomPermissions(r.customPermissions)
        : ROLE_PERMISSIONS[r.roleKey];
      const grants = new Set(r.grantKeys.filter(isPermissionKey));
      return resolveScopeIn(table, permission, grants, AUTHZ_OPTIONS) === "ALL";
    })
    .map((r) => r.userId);
}

export type NotificationRow = {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  href: string;
  createdAt: Date;
  read: boolean;
};

/** My latest notifications in this business, newest first, and how many are unread. */
export async function listMyNotifications(
  db: Db,
  actor: Actor,
  orgId: string,
  limit = 30,
): Promise<{ items: NotificationRow[]; unread: number }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const mine = and(eq(notifications.orgId, orgId), eq(notifications.userId, actor.userId));
    const rows = await tx
      .select()
      .from(notifications)
      .where(mine)
      .orderBy(desc(notifications.createdAt))
      .limit(Math.min(100, Math.max(1, limit)));
    const [count] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(mine, isNull(notifications.readAt)));
    return {
      items: rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        title: r.title,
        body: r.body,
        href: r.href,
        createdAt: r.createdAt,
        read: r.readAt !== null,
      })),
      unread: count?.n ?? 0,
    };
  });
}

const idsInput = z.array(z.uuid()).max(200);

/** Old, read notifications are cleared away after 60 days so the bell stays light. */
const KEEP_DAYS = 60;

/** Marks some of my notifications read, or all of them (`"all"`). */
export async function markNotificationsRead(
  db: Db,
  actor: Actor,
  orgId: string,
  ids: string[] | "all",
): Promise<void> {
  await withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const mine = and(
      eq(notifications.orgId, orgId),
      eq(notifications.userId, actor.userId),
      isNull(notifications.readAt),
    );
    // tidy: my read notifications older than KEEP_DAYS go, so the bell stays light
    await tx
      .delete(notifications)
      .where(
        and(
          eq(notifications.orgId, orgId),
          eq(notifications.userId, actor.userId),
          sql`${notifications.readAt} is not null and ${notifications.createdAt} < now() - make_interval(days => ${KEEP_DAYS})`,
        ),
      );
    if (ids === "all") {
      await tx.update(notifications).set({ readAt: new Date() }).where(mine);
      return;
    }
    const list = idsInput.safeParse(ids);
    if (!list.success || !list.data.length) return;
    await tx
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(mine, inArray(notifications.id, list.data)));
  });
}

/**
 * Once a day per business: invoices that have gone overdue (to whoever handles invoices),
 * tasks and follow-ups due today (to the people on them) and products running low (to whoever
 * manages stock). Returns false when it already ran today. Cheap to call on every visit.
 */
export async function runDailyChecks(db: Db, orgId: string, today: string): Promise<boolean> {
  return withTenant(db, { orgId, userId: SYSTEM_USER }, async (tx) => {
    const claimed = await tx
      .insert(orgDailyRuns)
      .values({ orgId, ranOn: today })
      .onConflictDoUpdate({
        target: orgDailyRuns.orgId,
        set: { ranOn: today },
        setWhere: lt(orgDailyRuns.ranOn, today),
      })
      .returning({ orgId: orgDailyRuns.orgId });
    if (!claimed.length) return false;

    // invoices that are past their due date and not paid
    const overdue = await tx
      .select({
        id: invoices.id,
        number: invoices.number,
        dueDate: invoices.dueDate,
        totalMinor: invoices.totalMinor,
        paidMinor: invoices.paidMinor,
        currency: invoices.currency,
        client: sql<string>`(select c.name from contacts c where c.id = "invoices"."contact_id")`,
      })
      .from(invoices)
      .where(
        and(
          eq(invoices.orgId, orgId),
          inArray(invoices.status, ["issued", "partially_paid"]),
          lt(invoices.dueDate, today),
        ),
      );
    if (overdue.length) {
      const finance = await membersWith(tx, orgId, "finance.invoice.read");
      for (const inv of overdue) {
        const owed = Number(inv.totalMinor - inv.paidMinor) / 100;
        await notify(tx, orgId, SYSTEM_USER, finance, {
          kind: "invoice_overdue",
          title: `${inv.number ?? "An invoice"} is overdue`,
          body: `${inv.client ?? "A client"} owes ${inv.currency} ${owed.toLocaleString("en-LK", { minimumFractionDigits: 2 })}, due ${inv.dueDate}.`,
          href: `/dashboard/finance/invoices/${inv.id}`,
          dedupeKey: `invoice-overdue:${inv.id}`,
        });
      }
    }

    // tasks due today, to the people on them
    const dueTasks = await tx
      .select({ id: tasks.id, title: tasks.title, userId: taskAssignees.userId })
      .from(tasks)
      .innerJoin(taskAssignees, eq(taskAssignees.taskId, tasks.id))
      .where(and(eq(tasks.orgId, orgId), eq(tasks.dueDate, today), sql`${tasks.status} <> 'done'`));
    for (const t of dueTasks)
      await notify(tx, orgId, SYSTEM_USER, [t.userId], {
        kind: "due_today",
        title: `Due today: ${t.title}`,
        href: `/dashboard/tasks/${t.id}`,
        dedupeKey: `task-due:${t.id}:${today}`,
      });

    // follow-ups due today
    const dueFollowUps = await tx
      .select({ id: followUps.id, title: followUps.title, userId: followUps.assigneeId })
      .from(followUps)
      .where(
        and(eq(followUps.orgId, orgId), eq(followUps.dueDate, today), isNull(followUps.doneAt)),
      );
    for (const f of dueFollowUps)
      await notify(tx, orgId, SYSTEM_USER, [f.userId], {
        kind: "due_today",
        title: `Follow up today: ${f.title}`,
        href: "/dashboard/follow-ups",
        dedupeKey: `follow-up-due:${f.id}:${today}`,
      });

    // products at or below their warning level (said again once a week while they stay low)
    const low = await tx
      .select({
        id: items.id,
        name: items.name,
        lowStockAt: items.lowStockAt,
        onHand: sql<number>`(select coalesce(sum(m.quantity), 0)::int from stock_moves m where m.item_id = "items"."id")`,
      })
      .from(items)
      .where(
        and(
          eq(items.orgId, orgId),
          eq(items.kind, "product"),
          eq(items.trackStock, true),
          isNull(items.archivedAt),
        ),
      );
    const running = low.filter((i) => i.lowStockAt !== null && i.onHand <= i.lowStockAt);
    if (running.length) {
      const stock = await membersWith(tx, orgId, "logistics.stock.manage");
      const week = weekOf(today);
      for (const i of running)
        await notify(tx, orgId, SYSTEM_USER, stock, {
          kind: "low_stock",
          title: i.onHand <= 0 ? `${i.name} is out of stock` : `${i.name} is running low`,
          body: i.onHand <= 0 ? "None left." : `${i.onHand} left.`,
          href: "/dashboard/inventory",
          dedupeKey: `low-stock:${i.id}:${week}`,
        });
    }

    return true;
  });
}

/** The Monday of the week a date falls in ("2026-12-14"). */
function weekOf(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

// ---------- the morning email ----------

/** Every business, for the once-a-day job (only their ids; see migration 0048). */
export async function dailyJobOrgIds(db: Db): Promise<string[]> {
  return withTenant(db, { orgId: null, userId: SYSTEM_USER }, async (tx) => {
    const r = await tx.execute<{ id: string }>(sql`select daily_job_org_ids() as id`);
    return r.rows.map((x) => x.id);
  });
}

export type DailySummary = {
  userId: string;
  email: string;
  name: string | null;
  businessName: string;
  /** Unread things from the last day and a half, newest first (up to 8). */
  items: { title: string; body: string | null; href: string }[];
  /** All unread, for "and 4 more". */
  unread: number;
};

/**
 * For one business: what each person who wants the morning email hasn't seen yet. People with
 * nothing new are left out, so nobody gets an empty email.
 */
export async function dailySummaries(db: Db, orgId: string): Promise<DailySummary[]> {
  const people = await withTenant(db, { orgId, userId: SYSTEM_USER }, (tx) =>
    tx
      .select({
        userId: memberships.userId,
        email: users.email,
        name: users.fullName,
        business: sql<string>`(select o.name from organizations o where o.id = ${orgId})`,
      })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(
        and(
          eq(memberships.orgId, orgId),
          eq(memberships.status, "active"),
          eq(users.dailyEmail, true),
        ),
      ),
  );
  const out: DailySummary[] = [];
  for (const p of people) {
    // each person's notifications are only readable as that person
    const mine = await withTenant(db, { orgId, userId: p.userId }, async (tx) => {
      const unread = and(
        eq(notifications.orgId, orgId),
        eq(notifications.userId, p.userId),
        isNull(notifications.readAt),
      );
      const rows = await tx
        .select({ title: notifications.title, body: notifications.body, href: notifications.href })
        .from(notifications)
        .where(and(unread, sql`${notifications.createdAt} > now() - interval '36 hours'`))
        .orderBy(desc(notifications.createdAt))
        .limit(8);
      const [c] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(notifications)
        .where(unread);
      return { rows, count: c?.n ?? 0 };
    });
    if (!mine.rows.length) continue;
    out.push({
      userId: p.userId,
      email: p.email,
      name: p.name,
      businessName: p.business,
      items: mine.rows,
      unread: mine.count,
    });
  }
  return out;
}

/** The morning email on or off, for me (in every business). */
export async function setMyDailyEmail(db: Db, actor: Actor, on: boolean): Promise<void> {
  await withTenant(db, { orgId: null, userId: actor.userId }, (tx) =>
    tx
      .update(users)
      .set({ dailyEmail: on, updatedAt: new Date() })
      .where(eq(users.id, actor.userId)),
  );
}
