import {
  auditEvents,
  contacts,
  deals,
  followUps,
  memberships,
  organizations,
  users,
  withTenant,
  type Db,
  type Tx,
} from "@obd/db";
import {
  addDays,
  dateIn,
  displayName,
  FOLLOW_UP_KINDS,
  followUpState,
  isOpenStage,
  type FollowUpKind,
  type FollowUpState,
} from "@obd/domain";
import { and, asc, desc, eq, gt, isNotNull, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { AppError } from "./errors";
import { optionalText, optionalUuid, parseInput } from "./input";
import { scopeOf } from "./invoices";
import type { Actor } from "./organizations";
import type { Person } from "./tasks";
import { nameOf, notify } from "./notifications";

/**
 * Follow-ups: calls, meetings, emails and visits someone has to make by a day, linked to a deal
 * and/or a client. They follow the Clients permissions, like deals: people who see every client
 * see every follow-up; anyone else sees the ones assigned to them or that they made. Adding needs
 * "add a client"; ticking off, changing or deleting needs "edit a client" (your own, unless you
 * can edit every client).
 */

const NOT_FOUND = () => new AppError("NOT_FOUND", "Follow-up not found.");
const FORBIDDEN = () => new AppError("FORBIDDEN", "You don't have permission to do that.");

async function rights(tx: Tx, actor: Actor, orgId: string) {
  const [read, create, update] = await Promise.all([
    scopeOf(tx, actor, orgId, "crm.contact.read"),
    scopeOf(tx, actor, orgId, "crm.contact.create"),
    scopeOf(tx, actor, orgId, "crm.contact.update"),
  ]);
  if (!read) throw FORBIDDEN();
  return {
    seeAll: read === "ALL",
    canCreate: Boolean(create),
    canEdit: Boolean(update),
    canEditAll: update === "ALL",
  };
}
type Rights = Awaited<ReturnType<typeof rights>>;

const mine = (actor: Actor) =>
  or(eq(followUps.assigneeId, actor.userId), eq(followUps.createdBy, actor.userId))!;
const isMine = (actor: Actor, f: { assigneeId: string; createdBy: string }) =>
  f.assigneeId === actor.userId || f.createdBy === actor.userId;

async function todayOf(tx: Tx, orgId: string) {
  const [org] = await tx
    .select({ tz: organizations.timezone })
    .from(organizations)
    .where(eq(organizations.id, orgId));
  return dateIn(new Date(), org?.tz ?? "Asia/Colombo");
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
    entityType: "follow_up",
    entityId: id,
    data,
  });
}

// ---------- reading ----------

/** Everyone active in the business, for the "who" picker. */
async function teamPeople(tx: Tx, orgId: string): Promise<Person[]> {
  return (
    await tx
      .select({ userId: users.id, fullName: users.fullName, email: users.email })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.orgId, orgId), eq(memberships.status, "active")))
  )
    .map((p) => ({ userId: p.userId, name: displayName(p.fullName, p.email) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export type FollowUp = {
  id: string;
  title: string;
  kind: FollowUpKind;
  dueDate: string;
  dueTime: string | null;
  state: FollowUpState;
  notes: string | null;
  deal: { id: string; title: string } | null;
  contact: { id: string; name: string } | null;
  assignee: Person;
  doneAt: Date | null;
  canEdit: boolean;
};

const assignee = alias(users, "assignee");

function select(tx: Tx) {
  return tx
    .select({
      id: followUps.id,
      title: followUps.title,
      kind: followUps.kind,
      dueDate: followUps.dueDate,
      dueTime: followUps.dueTime,
      notes: followUps.notes,
      dealId: followUps.dealId,
      dealTitle: deals.title,
      contactId: followUps.contactId,
      contactName: contacts.name,
      assigneeId: followUps.assigneeId,
      assigneeName: assignee.fullName,
      assigneeEmail: assignee.email,
      createdBy: followUps.createdBy,
      doneAt: followUps.doneAt,
    })
    .from(followUps)
    .innerJoin(assignee, eq(assignee.id, followUps.assigneeId))
    .leftJoin(deals, eq(deals.id, followUps.dealId))
    .leftJoin(contacts, eq(contacts.id, followUps.contactId))
    .$dynamic();
}
type Row = Awaited<ReturnType<ReturnType<typeof select>["execute"]>>[number];

function toFollowUp(r: Row, actor: Actor, can: Rights, today: string): FollowUp {
  return {
    id: r.id,
    title: r.title,
    kind: r.kind as FollowUpKind,
    dueDate: r.dueDate,
    dueTime: r.dueTime,
    state: followUpState(r.dueDate, today, Boolean(r.doneAt)),
    notes: r.notes,
    deal: r.dealId && r.dealTitle ? { id: r.dealId, title: r.dealTitle } : null,
    contact: r.contactId && r.contactName ? { id: r.contactId, name: r.contactName } : null,
    assignee: { userId: r.assigneeId, name: displayName(r.assigneeName, r.assigneeEmail) },
    doneAt: r.doneAt,
    canEdit: can.canEditAll || (can.canEdit && isMine(actor, r)),
  };
}

export type FollowUpView = "due" | "upcoming" | "done";

export type FollowUpList = {
  today: string;
  view: FollowUpView;
  items: FollowUp[];
  counts: { due: number; overdue: number; upcoming: number };
  /** For the "new follow-up" form. */
  people: Person[];
  deals: { id: string; title: string; contactId: string | null }[];
  contacts: { id: string; name: string }[];
  canCreate: boolean;
  seeAll: boolean;
};

const listInput = z.object({
  view: z.enum(["due", "upcoming", "done"]).catch("due"),
  /** Only the ones assigned to me (for people who see everyone's). */
  mine: z.preprocess((v) => v === true || v === "1" || v === "true", z.boolean()).catch(false),
});

/** The Follow-ups page: due (today and late), upcoming, or done. */
export async function listFollowUps(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown = {},
): Promise<FollowUpList> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const can = await rights(tx, actor, orgId);
    const q = parseInput(listInput, input ?? {});
    const today = await todayOf(tx, orgId);
    const visible: SQL[] = [eq(followUps.orgId, orgId)];
    if (!can.seeAll) visible.push(mine(actor));
    if (q.mine) visible.push(eq(followUps.assigneeId, actor.userId));
    const where = and(...visible)!;

    const view =
      q.view === "done"
        ? isNotNull(followUps.doneAt)
        : q.view === "upcoming"
          ? and(isNull(followUps.doneAt), gt(followUps.dueDate, today))
          : and(isNull(followUps.doneAt), lte(followUps.dueDate, today));
    const rows = await select(tx)
      .where(and(where, view))
      .orderBy(
        ...(q.view === "done"
          ? [desc(followUps.doneAt)]
          : [asc(followUps.dueDate), asc(sql`coalesce(${followUps.dueTime}, '99:99')`)]),
      )
      .limit(q.view === "done" ? 100 : 500);

    const [counts] = await tx
      .select({
        due: sql<number>`count(*) filter (where ${followUps.doneAt} is null and ${followUps.dueDate} <= ${today})::int`,
        overdue: sql<number>`count(*) filter (where ${followUps.doneAt} is null and ${followUps.dueDate} < ${today})::int`,
        upcoming: sql<number>`count(*) filter (where ${followUps.doneAt} is null and ${followUps.dueDate} > ${today})::int`,
      })
      .from(followUps)
      .where(where);

    const people = await teamPeople(tx, orgId);
    const openDeals = (
      await tx
        .select({
          id: deals.id,
          title: deals.title,
          stage: deals.stage,
          contactId: deals.contactId,
        })
        .from(deals)
        .where(
          and(
            eq(deals.orgId, orgId),
            can.seeAll
              ? undefined
              : or(eq(deals.ownerId, actor.userId), eq(deals.createdBy, actor.userId)),
          ),
        )
        .orderBy(asc(deals.title))
        .limit(500)
    ).filter((d) => isOpenStage(d.stage as never));
    const clientList = await tx
      .select({ id: contacts.id, name: contacts.name })
      .from(contacts)
      .where(eq(contacts.orgId, orgId))
      .orderBy(asc(contacts.name))
      .limit(1000);

    return {
      today,
      view: q.view,
      items: rows.map((r) => toFollowUp(r, actor, can, today)),
      counts: counts ?? { due: 0, overdue: 0, upcoming: 0 },
      people,
      deals: openDeals.map(({ id, title, contactId }) => ({ id, title, contactId })),
      contacts: can.seeAll ? clientList : [],
      canCreate: can.canCreate,
      seeAll: can.seeAll,
    };
  });
}

/** The open follow-ups (and the last few done) of one deal or one client, for its page. */
export async function followUpsFor(
  db: Db,
  actor: Actor,
  orgId: string,
  of: { dealId?: string; contactId?: string },
): Promise<{
  today: string;
  open: FollowUp[];
  done: FollowUp[];
  canCreate: boolean;
  people: Person[];
}> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const can = await rights(tx, actor, orgId);
    const today = await todayOf(tx, orgId);
    const link = of.dealId
      ? eq(followUps.dealId, of.dealId)
      : of.contactId
        ? eq(followUps.contactId, of.contactId)
        : sql`false`;
    const where = and(eq(followUps.orgId, orgId), link, can.seeAll ? undefined : mine(actor));
    const open = await select(tx)
      .where(and(where, isNull(followUps.doneAt)))
      .orderBy(asc(followUps.dueDate))
      .limit(50);
    const done = await select(tx)
      .where(and(where, isNotNull(followUps.doneAt)))
      .orderBy(desc(followUps.doneAt))
      .limit(5);
    const map = (rows: Row[]) => rows.map((r) => toFollowUp(r, actor, can, today));
    const people = can.canCreate ? await teamPeople(tx, orgId) : [];
    return { today, open: map(open), done: map(done), canCreate: can.canCreate, people };
  });
}

/** For Home: my open follow-ups due today or late (null when I can't see clients). */
export async function myFollowUpsDue(db: Db, actor: Actor, orgId: string) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const read = await scopeOf(tx, actor, orgId, "crm.contact.read");
    if (!read) return null;
    const today = await todayOf(tx, orgId);
    const [row] = await tx
      .select({
        due: sql<number>`count(*)::int`,
        overdue: sql<number>`count(*) filter (where ${followUps.dueDate} < ${today})::int`,
      })
      .from(followUps)
      .where(
        and(
          eq(followUps.orgId, orgId),
          eq(followUps.assigneeId, actor.userId),
          isNull(followUps.doneAt),
          lte(followUps.dueDate, today),
        ),
      );
    return { due: row?.due ?? 0, overdue: row?.overdue ?? 0 };
  });
}

// ---------- writing ----------

const time = z.preprocess(
  (v) => (v === "" || v == null ? null : v),
  z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a time like 14:30")
    .nullable(),
);

const createInput = z.object({
  title: z.string("Say what to do").trim().min(1, "Say what to do").max(200),
  kind: z.enum(FOLLOW_UP_KINDS).catch("call"),
  dueDate: z.iso.date("Choose the day"),
  dueTime: time,
  dealId: optionalUuid,
  contactId: optionalUuid,
  assigneeId: optionalUuid,
  notes: optionalText(1000),
});

/** Adds a follow-up. Without a person it is mine; a deal's client is linked too. */
export async function createFollowUp(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
): Promise<{ id: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const can = await rights(tx, actor, orgId);
    if (!can.canCreate) throw FORBIDDEN();
    const q = parseInput(createInput, input);
    const today = await todayOf(tx, orgId);
    if (q.dueDate < addDays(today, -365) || q.dueDate > addDays(today, 3 * 365))
      throw new AppError("VALIDATION", "Choose a day within the next three years.");

    let contactId = q.contactId ?? null;
    if (q.dealId) {
      const [d] = await tx
        .select({
          id: deals.id,
          contactId: deals.contactId,
          ownerId: deals.ownerId,
          createdBy: deals.createdBy,
        })
        .from(deals)
        .where(and(eq(deals.orgId, orgId), eq(deals.id, q.dealId)));
      if (!d || (!can.seeAll && d.ownerId !== actor.userId && d.createdBy !== actor.userId))
        throw new AppError("VALIDATION", "Choose one of your deals.");
      contactId ??= d.contactId;
    }
    if (contactId) {
      const [c] = await tx
        .select({ id: contacts.id })
        .from(contacts)
        .where(and(eq(contacts.orgId, orgId), eq(contacts.id, contactId)));
      if (!c) throw new AppError("VALIDATION", "Choose a client from the list.");
    }
    const assigneeId = q.assigneeId ?? actor.userId;
    if (assigneeId !== actor.userId) {
      const [m] = await tx
        .select({ id: memberships.userId })
        .from(memberships)
        .where(
          and(
            eq(memberships.orgId, orgId),
            eq(memberships.userId, assigneeId),
            eq(memberships.status, "active"),
          ),
        );
      if (!m) throw new AppError("VALIDATION", "Choose someone on the team.");
    }
    const [row] = await tx
      .insert(followUps)
      .values({
        orgId,
        title: q.title,
        kind: q.kind,
        dueDate: q.dueDate,
        dueTime: q.dueTime,
        dealId: q.dealId ?? null,
        contactId,
        assigneeId,
        createdBy: actor.userId,
        notes: q.notes,
      })
      .returning({ id: followUps.id });
    await audit(tx, actor, orgId, "crm.follow_up.create", row!.id, {
      title: q.title,
      dueDate: q.dueDate,
      assigneeId,
    });
    await notify(tx, orgId, actor.userId, [assigneeId], {
      kind: "follow_up_assigned",
      title: `${await nameOf(tx, actor.userId)} asked you to follow up: ${q.title}`,
      body: `By ${q.dueDate}${q.dueTime ? ` at ${q.dueTime}` : ""}`,
      href: "/dashboard/follow-ups",
    });
    return { id: row!.id };
  });
}

async function loadEditable(tx: Tx, actor: Actor, orgId: string, id: string) {
  const can = await rights(tx, actor, orgId);
  if (!z.uuid().safeParse(id).success) throw NOT_FOUND();
  const [f] = await tx
    .select()
    .from(followUps)
    .where(and(eq(followUps.orgId, orgId), eq(followUps.id, id)));
  if (!f || (!can.seeAll && !isMine(actor, f))) throw NOT_FOUND();
  if (!(can.canEditAll || (can.canEdit && isMine(actor, f)))) throw FORBIDDEN();
  return f;
}

/** Ticks a follow-up off, or back on. */
export async function setFollowUpDone(
  db: Db,
  actor: Actor,
  orgId: string,
  id: string,
  done: boolean,
) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const f = await loadEditable(tx, actor, orgId, id);
    await tx
      .update(followUps)
      .set({
        doneAt: done ? new Date() : null,
        doneBy: done ? actor.userId : null,
        updatedAt: new Date(),
      })
      .where(eq(followUps.id, f.id));
    await audit(tx, actor, orgId, done ? "crm.follow_up.done" : "crm.follow_up.reopen", f.id, {});
  });
}

/** Removes a follow-up that is no longer needed. */
export async function deleteFollowUp(db: Db, actor: Actor, orgId: string, id: string) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const f = await loadEditable(tx, actor, orgId, id);
    await tx.delete(followUps).where(eq(followUps.id, f.id));
    await audit(tx, actor, orgId, "crm.follow_up.delete", f.id, { title: f.title });
  });
}
