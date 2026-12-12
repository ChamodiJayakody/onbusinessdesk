import {
  auditEvents,
  calendarEventAttendees,
  calendarEvents,
  contacts,
  invoices,
  memberships,
  organizations,
  projects,
  taskAssignees,
  tasks,
  users,
  withTenant,
  type Db,
  type Tx,
} from "@obd/db";
import {
  addDays,
  daysBetween,
  dateIn,
  displayName,
  eventDays,
  eventIcs,
  isIsoDate,
  isTime,
  taskKey,
  timeIn,
  zonedTime,
} from "@obd/domain";
import { and, asc, eq, gt, gte, inArray, lt, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { authorize } from "./authorization";
import { AppError } from "./errors";
import { isUuid, optionalText, optionalUuid, parseInput } from "./input";
import { covers, myProjectIds, scopeOf } from "./invoices";
import { leaveBetween } from "./leave";
import { holidaysBetween } from "./people";
import type { Actor } from "./organizations";
import type { Person } from "./tasks";

/**
 * The business calendar: events (meetings, visits, holidays) plus the dates that already live in
 * the app: task due dates, project start and due dates, invoice due dates. Each kind follows its
 * own permissions: you only see tasks, projects and invoices you could open anyway.
 *
 * Who may do what (until the permission sheet gets calendar rows):
 *  - see the calendar: anyone who can see tasks
 *  - add events: anyone who can create tasks or comment (everyone except Viewers)
 *  - change or delete an event: the person who made it, or Owners and Admins
 */

const FORBIDDEN = () => new AppError("FORBIDDEN", "You don't have permission to do that.");
const NOT_FOUND = () => new AppError("NOT_FOUND", "Event not found.");

export const CALENDAR_KINDS = ["event", "task", "project", "invoice", "leave", "holiday"] as const;
export type CalendarKind = (typeof CALENDAR_KINDS)[number];

// ---------- shared ----------

async function timeZoneOf(tx: Tx, orgId: string) {
  const [org] = await tx
    .select({ tz: organizations.timezone })
    .from(organizations)
    .where(eq(organizations.id, orgId));
  return org?.tz ?? "Asia/Colombo";
}

async function rights(tx: Tx, actor: Actor, orgId: string) {
  await authorize(tx, actor, orgId, "project.task.read");
  const [create, comment, manage] = await Promise.all([
    scopeOf(tx, actor, orgId, "project.task.create"),
    scopeOf(tx, actor, orgId, "project.comment.create"),
    scopeOf(tx, actor, orgId, "org.settings.update"),
  ]);
  return { canCreate: Boolean(create || comment), canManageAll: manage === "ALL" };
}

/** Events I may see: open to everyone, made by me, or I'm invited (Owners and Admins see all). */
const visibleToMe = (actor: Actor, manageAll: boolean) =>
  manageAll
    ? undefined
    : or(
        eq(calendarEvents.visibility, "everyone"),
        eq(calendarEvents.createdBy, actor.userId),
        sql`exists (select 1 from ${calendarEventAttendees} a where a.event_id = "calendar_events"."id" and a.user_id = ${actor.userId})`,
      );

// ---------- the combined feed ----------

export type CalendarItem = {
  key: string;
  kind: CalendarKind;
  id: string;
  title: string;
  /** The days it shows on (YYYY-MM-DD, business time zone). */
  days: string[];
  allDay: boolean;
  /** "HH:MM" for timed events, else null. */
  start: string | null;
  end: string | null;
  href: string;
  /** A short second line: project, client, location. */
  sub: string | null;
  done: boolean;
  overdue: boolean;
};

export type CalendarFeed = {
  items: CalendarItem[];
  today: string;
  timeZone: string;
  canCreate: boolean;
  /** Which kinds this person can see at all (for the filter). */
  kinds: CalendarKind[];
};

const feedInput = z.object({
  from: z.string().refine(isIsoDate, "Enter a valid date"),
  to: z.string().refine(isIsoDate, "Enter a valid date"),
  kinds: z.array(z.enum(CALENDAR_KINDS)).optional(),
  /** Only my things: events I'm in, tasks I'm on, projects I'm on (no invoices). */
  mine: z.boolean().default(false),
});

/** Everything on the calendar between two days (inclusive), at most ~100 days. */
export async function getCalendar(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
): Promise<CalendarFeed> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { canCreate, canManageAll } = await rights(tx, actor, orgId);
    const q = parseInput(feedInput, input);
    if (q.to < q.from || q.to > addDays(q.from, 100))
      throw new AppError("VALIDATION", "Choose a shorter date range.");
    const tz = await timeZoneOf(tx, orgId);
    const today = dateIn(new Date(), tz);
    const [projectScope, taskScope, invoiceScope] = await Promise.all([
      scopeOf(tx, actor, orgId, "project.project.read"),
      scopeOf(tx, actor, orgId, "project.task.read"),
      scopeOf(tx, actor, orgId, "finance.invoice.read"),
    ]);
    const mineProjects = await myProjectIds(tx, orgId, actor.userId);
    const available: CalendarKind[] = [
      "event",
      ...(taskScope ? (["task"] as const) : []),
      ...(projectScope ? (["project"] as const) : []),
      ...(invoiceScope ? (["invoice"] as const) : []),
      "leave",
      "holiday",
    ];
    const wanted = new Set((q.kinds ?? available).filter((k) => available.includes(k)));
    const items: CalendarItem[] = [];
    const onMyProjects = (col: typeof tasks.projectId | typeof projects.id) =>
      mineProjects.length ? inArray(col, mineProjects) : sql`false`;

    // events
    if (wanted.has("event")) {
      const fromAt = zonedTime(q.from, "00:00", tz);
      const toAt = zonedTime(addDays(q.to, 1), "00:00", tz);
      const rows = await tx
        .select({
          id: calendarEvents.id,
          title: calendarEvents.title,
          location: calendarEvents.location,
          startsAt: calendarEvents.startsAt,
          endsAt: calendarEvents.endsAt,
          allDay: calendarEvents.allDay,
          projectName: projects.name,
        })
        .from(calendarEvents)
        .leftJoin(projects, eq(projects.id, calendarEvents.projectId))
        .where(
          and(
            eq(calendarEvents.orgId, orgId),
            lt(calendarEvents.startsAt, toAt),
            gte(calendarEvents.endsAt, fromAt),
            visibleToMe(actor, canManageAll),
            q.mine
              ? or(
                  eq(calendarEvents.createdBy, actor.userId),
                  sql`exists (select 1 from ${calendarEventAttendees} a where a.event_id = "calendar_events"."id" and a.user_id = ${actor.userId})`,
                )
              : undefined,
          ),
        )
        .orderBy(asc(calendarEvents.startsAt))
        .limit(1000);
      for (const e of rows) {
        items.push({
          key: `event:${e.id}`,
          kind: "event",
          id: e.id,
          title: e.title,
          days: eventDays(e.startsAt, e.endsAt, tz, e.allDay).filter(
            (d) => d >= q.from && d <= q.to,
          ),
          allDay: e.allDay,
          start: e.allDay ? null : timeIn(e.startsAt, tz),
          end: e.allDay ? null : timeIn(e.endsAt, tz),
          href: `/dashboard/calendar/events/${e.id}`,
          sub: e.location ?? e.projectName ?? null,
          done: false,
          overdue: false,
        });
      }
    }

    // task due dates
    if (wanted.has("task")) {
      const rows = await tx
        .select({
          id: tasks.id,
          number: tasks.number,
          title: tasks.title,
          status: tasks.status,
          dueDate: tasks.dueDate,
          projectName: projects.name,
        })
        .from(tasks)
        .innerJoin(projects, eq(projects.id, tasks.projectId))
        .where(
          and(
            eq(tasks.orgId, orgId),
            gte(tasks.dueDate, q.from),
            lte(tasks.dueDate, q.to),
            sql`${projects.status} <> 'archived'`,
            projectScope === "ALL" && taskScope === "ALL"
              ? undefined
              : onMyProjects(tasks.projectId),
            q.mine
              ? sql`exists (select 1 from ${taskAssignees} ta where ta.task_id = ${tasks.id} and ta.user_id = ${actor.userId})`
              : undefined,
          ),
        )
        .limit(1000);
      for (const t of rows) {
        items.push({
          key: `task:${t.id}`,
          kind: "task",
          id: t.id,
          title: `${taskKey(t.number)} ${t.title}`,
          days: [t.dueDate!],
          allDay: true,
          start: null,
          end: null,
          href: `/dashboard/tasks/${t.id}`,
          sub: t.projectName,
          done: t.status === "done",
          overdue: t.status !== "done" && t.dueDate! < today,
        });
      }
    }

    // project start and due dates
    if (wanted.has("project")) {
      const rows = await tx
        .select({
          id: projects.id,
          name: projects.name,
          status: projects.status,
          startDate: projects.startDate,
          dueDate: projects.dueDate,
        })
        .from(projects)
        .where(
          and(
            eq(projects.orgId, orgId),
            sql`${projects.status} <> 'archived'`,
            or(
              and(gte(projects.startDate, q.from), lte(projects.startDate, q.to)),
              and(gte(projects.dueDate, q.from), lte(projects.dueDate, q.to)),
            ),
            projectScope === "ALL" && !q.mine ? undefined : onMyProjects(projects.id),
          ),
        )
        .limit(500);
      for (const p of rows) {
        const href = `/dashboard/projects/${p.id}`;
        if (p.startDate && p.startDate >= q.from && p.startDate <= q.to)
          items.push({
            key: `project-start:${p.id}`,
            kind: "project",
            id: p.id,
            title: `${p.name} starts`,
            days: [p.startDate],
            allDay: true,
            start: null,
            end: null,
            href,
            sub: null,
            done: false,
            overdue: false,
          });
        if (p.dueDate && p.dueDate >= q.from && p.dueDate <= q.to)
          items.push({
            key: `project-due:${p.id}`,
            kind: "project",
            id: p.id,
            title: `${p.name} due`,
            days: [p.dueDate],
            allDay: true,
            start: null,
            end: null,
            href,
            sub: null,
            done: p.status === "completed",
            overdue: p.status !== "completed" && p.dueDate < today,
          });
      }
    }

    // invoices waiting to be paid
    if (wanted.has("invoice") && !q.mine) {
      const rows = await tx
        .select({
          id: invoices.id,
          number: invoices.number,
          dueDate: invoices.dueDate,
          projectId: invoices.projectId,
          clientName: contacts.name,
        })
        .from(invoices)
        .innerJoin(contacts, eq(contacts.id, invoices.contactId))
        .where(
          and(
            eq(invoices.orgId, orgId),
            inArray(invoices.status, ["issued", "partly_paid"]),
            gte(invoices.dueDate, q.from),
            lte(invoices.dueDate, q.to),
          ),
        )
        .limit(500);
      for (const i of rows.filter((r) => covers(invoiceScope, r.projectId, mineProjects))) {
        items.push({
          key: `invoice:${i.id}`,
          kind: "invoice",
          id: i.id,
          title: `${i.number ?? "Invoice"} due`,
          days: [i.dueDate],
          allDay: true,
          start: null,
          end: null,
          href: `/dashboard/finance/invoices/${i.id}`,
          sub: i.clientName,
          done: false,
          overdue: i.dueDate < today,
        });
      }
    }

    // approved leave: everyone sees who is off (not the kind or the reason)
    if (wanted.has("leave")) {
      for (const l of await leaveBetween(tx, orgId, q.from, q.to)) {
        if (q.mine && l.userId !== actor.userId) continue;
        items.push({
          key: `leave:${l.id}`,
          kind: "leave",
          id: l.id,
          title: `${l.name} on leave${l.halfDay === "am" ? " (morning)" : l.halfDay === "pm" ? " (afternoon)" : ""}`,
          days: daysBetween(l.startDate, l.endDate).filter((d) => d >= q.from && d <= q.to),
          allDay: true,
          start: null,
          end: null,
          href: "/dashboard/leave",
          sub: null,
          done: false,
          overdue: false,
        });
      }
    }

    // holidays have their own colour and filter: everyone sees them, even in "only mine"
    if (wanted.has("holiday")) {
      for (const h of await holidaysBetween(tx, orgId, q.from, q.to)) {
        items.push({
          key: `holiday:${h.id}`,
          kind: "holiday",
          id: h.id,
          title: h.name,
          days: [h.date],
          allDay: true,
          start: null,
          end: null,
          href: "/dashboard/holidays",
          sub: h.dayOff ? "Holiday" : "Holiday (we're open)",
          done: false,
          overdue: false,
        });
      }
    }

    // all-day things first, then by time
    items.sort(
      (a, b) =>
        Number(!a.allDay) - Number(!b.allDay) ||
        (a.start ?? "").localeCompare(b.start ?? "") ||
        a.title.localeCompare(b.title),
    );
    return { items, today, timeZone: tz, canCreate, kinds: available };
  });
}

// ---------- events ----------

const flag = z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean());
const time = z.preprocess(
  (v) => (v === "" || v == null ? null : v),
  z.string().refine(isTime, "Enter a valid time").nullable(),
);
export const eventInput = z.object({
  title: z.string().trim().min(2, "Give the event a title").max(200, "The title is too long"),
  description: optionalText(4000),
  location: optionalText(300),
  allDay: flag,
  startDate: z.string().refine(isIsoDate, "Enter a valid date"),
  startTime: time,
  /** The last day (all-day events) or the day it ends; empty = the start day. */
  endDate: z.preprocess(
    (v) => (v === "" || v == null ? null : v),
    z.string().refine(isIsoDate, "Enter a valid end date").nullable(),
  ),
  endTime: time,
  visibility: z.enum(["everyone", "invited"], "Choose who can see it").default("everyone"),
  projectId: optionalUuid,
  contactId: optionalUuid,
  attendeeIds: z
    .preprocess(
      (v) => (v == null ? [] : Array.isArray(v) ? v.filter((x) => x !== "") : [v]),
      z.array(z.uuid("Choose people from the list")).max(50, "Fifty people at most"),
    )
    .transform((ids) => [...new Set(ids)]),
});

/** Turns the form's dates and times into the instants stored. */
function eventTimes(data: z.output<typeof eventInput>, tz: string) {
  const endDate = data.endDate ?? data.startDate;
  if (data.allDay) {
    if (endDate < data.startDate)
      throw new AppError("VALIDATION", "The last day can't be before the first day.");
    if (endDate > addDays(data.startDate, 60))
      throw new AppError("VALIDATION", "An event can last at most 60 days.");
    return {
      startsAt: zonedTime(data.startDate, "00:00", tz),
      endsAt: zonedTime(endDate, "00:00", tz),
    };
  }
  if (!data.startTime) throw new AppError("VALIDATION", "Enter a start time, or tick All day.");
  const startsAt = zonedTime(data.startDate, data.startTime, tz);
  const endsAt = data.endTime
    ? zonedTime(endDate, data.endTime, tz)
    : new Date(startsAt.getTime() + 60 * 60000); // one hour by default
  if (endsAt < startsAt) throw new AppError("VALIDATION", "The event can't end before it starts.");
  if (endsAt.getTime() - startsAt.getTime() > 60 * 24 * 60 * 60000)
    throw new AppError("VALIDATION", "An event can last at most 60 days.");
  return { startsAt, endsAt };
}

/** Links and people must belong to this business (and the project must be one I can see). */
async function checkEventLinks(
  tx: Tx,
  actor: Actor,
  orgId: string,
  data: z.output<typeof eventInput>,
) {
  if (data.projectId) {
    const scope = await scopeOf(tx, actor, orgId, "project.project.read");
    const mine = await myProjectIds(tx, orgId, actor.userId);
    const [p] = await tx
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.id, data.projectId), eq(projects.orgId, orgId)));
    if (!p || !(scope === "ALL" || mine.includes(p.id)))
      throw new AppError("VALIDATION", "Choose a project from the list.");
  }
  if (data.contactId) {
    await authorize(tx, actor, orgId, "crm.contact.read").catch(() => {
      throw new AppError("VALIDATION", "Choose a client from the list.");
    });
    const [c] = await tx
      .select({ id: contacts.id })
      .from(contacts)
      .where(and(eq(contacts.id, data.contactId), eq(contacts.orgId, orgId)));
    if (!c) throw new AppError("VALIDATION", "Choose a client from the list.");
  }
  if (data.attendeeIds.length) {
    const active = await tx
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(
        and(
          eq(memberships.orgId, orgId),
          inArray(memberships.userId, data.attendeeIds),
          eq(memberships.status, "active"),
        ),
      );
    if (active.length !== data.attendeeIds.length)
      throw new AppError("VALIDATION", "Invite active members of this business.");
  }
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
    entityType: "calendar_event",
    entityId: id,
    data,
  });
}

export async function createEvent(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
): Promise<{ id: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { canCreate } = await rights(tx, actor, orgId);
    if (!canCreate) throw FORBIDDEN();
    const data = parseInput(eventInput, input);
    const tz = await timeZoneOf(tx, orgId);
    const times = eventTimes(data, tz);
    await checkEventLinks(tx, actor, orgId, data);
    const [row] = await tx
      .insert(calendarEvents)
      .values({
        orgId,
        title: data.title,
        description: data.description,
        location: data.location,
        allDay: data.allDay,
        ...times,
        visibility: data.visibility,
        projectId: data.projectId,
        contactId: data.contactId,
        createdBy: actor.userId,
      })
      .returning({ id: calendarEvents.id });
    if (data.attendeeIds.length)
      await tx
        .insert(calendarEventAttendees)
        .values(data.attendeeIds.map((userId) => ({ orgId, eventId: row!.id, userId })));
    await audit(tx, actor, orgId, "calendar.event_created", row!.id, {
      title: data.title,
      startsAt: times.startsAt.toISOString(),
      attendees: data.attendeeIds.length,
    });
    return { id: row!.id };
  });
}

/** An event I may see, and whether I may change it. Hidden events are "not found". */
async function loadEvent(tx: Tx, actor: Actor, orgId: string, id: string) {
  const r = await rights(tx, actor, orgId);
  const [event] = isUuid(id)
    ? await tx
        .select()
        .from(calendarEvents)
        .where(
          and(
            eq(calendarEvents.id, id),
            eq(calendarEvents.orgId, orgId),
            visibleToMe(actor, r.canManageAll),
          ),
        )
        .limit(1)
    : [];
  if (!event) throw NOT_FOUND();
  const canEdit = event.createdBy === actor.userId || r.canManageAll;
  return { event, canEdit };
}

export async function updateEvent(
  db: Db,
  actor: Actor,
  orgId: string,
  id: string,
  input: unknown,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { canEdit } = await loadEvent(tx, actor, orgId, id);
    if (!canEdit) throw FORBIDDEN();
    const data = parseInput(eventInput, input);
    const times = eventTimes(data, await timeZoneOf(tx, orgId));
    await checkEventLinks(tx, actor, orgId, data);
    await tx
      .update(calendarEvents)
      .set({
        title: data.title,
        description: data.description,
        location: data.location,
        allDay: data.allDay,
        ...times,
        visibility: data.visibility,
        projectId: data.projectId,
        contactId: data.contactId,
        updatedAt: new Date(),
      })
      .where(eq(calendarEvents.id, id));
    await tx.delete(calendarEventAttendees).where(eq(calendarEventAttendees.eventId, id));
    if (data.attendeeIds.length)
      await tx
        .insert(calendarEventAttendees)
        .values(data.attendeeIds.map((userId) => ({ orgId, eventId: id, userId })));
    await audit(tx, actor, orgId, "calendar.event_changed", id, {
      title: data.title,
      startsAt: times.startsAt.toISOString(),
    });
  });
}

export async function deleteEvent(db: Db, actor: Actor, orgId: string, id: string) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { event, canEdit } = await loadEvent(tx, actor, orgId, id);
    if (!canEdit) throw FORBIDDEN();
    await tx.delete(calendarEvents).where(eq(calendarEvents.id, id));
    await audit(tx, actor, orgId, "calendar.event_deleted", id, { title: event.title });
  });
}

export type EventDetail = {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  allDay: boolean;
  /** Form values, in the business's time zone. */
  startDate: string;
  startTime: string | null;
  endDate: string;
  endTime: string | null;
  visibility: "everyone" | "invited";
  project: { id: string; name: string } | null;
  contact: { id: string; name: string } | null;
  attendees: Person[];
  createdBy: Person | null;
  canEdit: boolean;
};

export async function getEvent(
  db: Db,
  actor: Actor,
  orgId: string,
  id: string,
): Promise<EventDetail> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { event, canEdit } = await loadEvent(tx, actor, orgId, id);
    const tz = await timeZoneOf(tx, orgId);
    const [project] = event.projectId
      ? await tx
          .select({ id: projects.id, name: projects.name })
          .from(projects)
          .where(eq(projects.id, event.projectId))
      : [];
    const [contact] = event.contactId
      ? await tx
          .select({ id: contacts.id, name: contacts.name })
          .from(contacts)
          .where(eq(contacts.id, event.contactId))
      : [];
    const people = await tx
      .select({ userId: users.id, fullName: users.fullName, email: users.email })
      .from(calendarEventAttendees)
      .innerJoin(users, eq(users.id, calendarEventAttendees.userId))
      .where(eq(calendarEventAttendees.eventId, id))
      .orderBy(asc(calendarEventAttendees.createdAt));
    const [creator] = await tx
      .select({ userId: users.id, fullName: users.fullName, email: users.email })
      .from(users)
      .where(eq(users.id, event.createdBy));
    const person = (u: { userId: string; fullName: string | null; email: string }) => ({
      userId: u.userId,
      name: displayName(u.fullName, u.email),
    });
    return {
      id: event.id,
      title: event.title,
      description: event.description,
      location: event.location,
      allDay: event.allDay,
      startDate: dateIn(event.startsAt, tz),
      startTime: event.allDay ? null : timeIn(event.startsAt, tz),
      endDate: dateIn(event.endsAt, tz),
      endTime: event.allDay ? null : timeIn(event.endsAt, tz),
      visibility: event.visibility === "invited" ? "invited" : "everyone",
      project: project ?? null,
      contact: contact ?? null,
      attendees: people.map(person),
      createdBy: creator ? person(creator) : null,
      canEdit,
    };
  });
}

/** The .ics file for an event I can see. */
export async function getEventIcs(
  db: Db,
  actor: Actor,
  orgId: string,
  id: string,
): Promise<{ filename: string; ics: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { event } = await loadEvent(tx, actor, orgId, id);
    const ics = eventIcs({ ...event, timeZone: await timeZoneOf(tx, orgId) });
    const slug = event.title
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60);
    return { filename: `${slug || "event"}.ics`, ics };
  });
}

export type EventFormOptions = {
  people: Person[];
  projects: { id: string; name: string }[];
  clients: { id: string; name: string }[];
  today: string;
  canCreate: boolean;
};

/** What the event form offers: active people, projects I can see, clients (if I see clients). */
export async function eventFormOptions(
  db: Db,
  actor: Actor,
  orgId: string,
): Promise<EventFormOptions> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { canCreate } = await rights(tx, actor, orgId);
    const people = await tx
      .select({ userId: users.id, fullName: users.fullName, email: users.email })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.orgId, orgId), eq(memberships.status, "active")));
    const projectScope = await scopeOf(tx, actor, orgId, "project.project.read");
    const mine = await myProjectIds(tx, orgId, actor.userId);
    const projectRows = await tx
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(
        and(
          eq(projects.orgId, orgId),
          sql`${projects.status} <> 'archived'`,
          projectScope === "ALL"
            ? undefined
            : mine.length
              ? inArray(projects.id, mine)
              : sql`false`,
        ),
      )
      .orderBy(asc(projects.name));
    const crm = await scopeOf(tx, actor, orgId, "crm.contact.read");
    const clients =
      crm === "ALL"
        ? await tx
            .select({ id: contacts.id, name: contacts.name })
            .from(contacts)
            .where(and(eq(contacts.orgId, orgId), eq(contacts.kind, "client")))
            .orderBy(asc(contacts.name))
        : [];
    return {
      people: people
        .map((p) => ({ userId: p.userId, name: displayName(p.fullName, p.email) }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      projects: projectRows,
      clients,
      today: dateIn(new Date(), await timeZoneOf(tx, orgId)),
      canCreate,
    };
  });
}

export type UpcomingEvent = {
  id: string;
  title: string;
  date: string;
  start: string | null;
  allDay: boolean;
  location: string | null;
};

export type DayEvent = {
  id: string;
  title: string;
  /** "09:30"; null for all-day events. */
  start: string | null;
  end: string | null;
  allDay: boolean;
  location: string | null;
};

/**
 * Every event of mine on one day (today by default), including ones already over: the home
 * page's timeline of the day. Timed events that start before or end after that day are cut
 * to it (00:00 / 24:00).
 */
export async function eventsOnDay(
  db: Db,
  actor: Actor,
  orgId: string,
  day?: string,
): Promise<{ day: string; now: string; events: DayEvent[] }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "project.task.read");
    const tz = await timeZoneOf(tx, orgId);
    const today = dateIn(new Date(), tz);
    const d = day && z.iso.date().safeParse(day).success ? day : today;
    const from = zonedTime(d, "00:00", tz);
    const to = zonedTime(addDays(d, 1), "00:00", tz);
    const rows = await tx
      .select({
        id: calendarEvents.id,
        title: calendarEvents.title,
        startsAt: calendarEvents.startsAt,
        endsAt: calendarEvents.endsAt,
        allDay: calendarEvents.allDay,
        location: calendarEvents.location,
      })
      .from(calendarEvents)
      .where(
        and(
          eq(calendarEvents.orgId, orgId),
          visibleToMe(actor, false),
          lt(calendarEvents.startsAt, to),
          // timed events must end after the day starts; all-day ones may end right at 00:00
          // (they are stored ending at the start of their last day, as upcomingEvents reads them)
          or(
            gt(calendarEvents.endsAt, from),
            and(eq(calendarEvents.allDay, true), gte(calendarEvents.endsAt, from)),
          ),
        ),
      )
      .orderBy(asc(calendarEvents.startsAt))
      .limit(50);
    const clip = (at: Date, fallback: string) => (dateIn(at, tz) === d ? timeIn(at, tz) : fallback);
    return {
      day: d,
      now: timeIn(new Date(), tz),
      events: rows.map((e) => ({
        id: e.id,
        title: e.title,
        start: e.allDay ? null : clip(e.startsAt, "00:00"),
        end: e.allDay ? null : clip(e.endsAt, "24:00"),
        allDay: e.allDay,
        location: e.location,
      })),
    };
  });
}

/** My next events (invited, made by me, or open to everyone) in the next two weeks. */
export async function upcomingEvents(
  db: Db,
  actor: Actor,
  orgId: string,
  limit = 5,
): Promise<UpcomingEvent[]> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "project.task.read");
    const tz = await timeZoneOf(tx, orgId);
    const today = dateIn(new Date(), tz);
    const now = new Date();
    const rows = await tx
      .select({
        id: calendarEvents.id,
        title: calendarEvents.title,
        startsAt: calendarEvents.startsAt,
        endsAt: calendarEvents.endsAt,
        allDay: calendarEvents.allDay,
        location: calendarEvents.location,
      })
      .from(calendarEvents)
      .where(
        and(
          eq(calendarEvents.orgId, orgId),
          visibleToMe(actor, false),
          // still on: timed events not finished, all-day events through their last day
          or(
            gte(calendarEvents.endsAt, now),
            and(
              eq(calendarEvents.allDay, true),
              gte(calendarEvents.endsAt, zonedTime(today, "00:00", tz)),
            ),
          ),
          lt(calendarEvents.startsAt, zonedTime(addDays(today, 15), "00:00", tz)),
        ),
      )
      .orderBy(asc(calendarEvents.startsAt))
      .limit(limit);
    return rows.map((e) => ({
      id: e.id,
      title: e.title,
      date: dateIn(e.startsAt, tz) < today ? today : dateIn(e.startsAt, tz),
      start: e.allDay ? null : timeIn(e.startsAt, tz),
      allDay: e.allDay,
      location: e.location,
    }));
  });
}
