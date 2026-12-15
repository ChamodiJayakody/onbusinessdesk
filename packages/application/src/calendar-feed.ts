import { createHash, randomBytes } from "node:crypto";
import { calendarFeeds, organizations, users, withTenant, type Db } from "@obd/db";
import { addDays, dateIn, feedIcs, zonedTime, type FeedEntry } from "@obd/domain";
import { and, eq, sql } from "drizzle-orm";
import { authorize } from "./authorization";
import { getCalendar } from "./calendar";
import { AppError } from "./errors";
import type { Actor } from "./organizations";

/**
 * A private calendar link per person per business, for Google Calendar ("From URL"), Apple or
 * Outlook. It shows that person's own calendar: events they're in (or open to everyone), tasks
 * they're on with due dates, and public holidays, from two weeks back to about three months ahead.
 *  - the link is the password: only its hash is kept, so it's shown once when made
 *  - making a new link stops the old one; so does leaving the business or losing access
 *  - Google fetches it again by itself every few hours, so changes show up late there
 */

const SYSTEM_USER = "00000000-0000-0000-0000-000000000000";
const hash = (secret: string) => createHash("sha256").update(secret).digest("hex");

export type CalendarLinkState = {
  exists: boolean;
  createdAt: Date | null;
  lastUsedAt: Date | null;
};

export async function getMyCalendarLink(
  db: Db,
  actor: Actor,
  orgId: string,
): Promise<CalendarLinkState> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "project.task.read");
    const [row] = await tx
      .select({ createdAt: calendarFeeds.createdAt, lastUsedAt: calendarFeeds.lastUsedAt })
      .from(calendarFeeds)
      .where(and(eq(calendarFeeds.orgId, orgId), eq(calendarFeeds.userId, actor.userId)));
    return {
      exists: Boolean(row),
      createdAt: row?.createdAt ?? null,
      lastUsedAt: row?.lastUsedAt ?? null,
    };
  });
}

/** Makes my link (replacing any old one) and returns its token, shown this once. */
export async function makeMyCalendarLink(db: Db, actor: Actor, orgId: string): Promise<string> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "project.task.read");
    const secret = randomBytes(24).toString("base64url");
    await tx
      .insert(calendarFeeds)
      .values({ orgId, userId: actor.userId, tokenHash: hash(secret) })
      .onConflictDoUpdate({
        target: [calendarFeeds.orgId, calendarFeeds.userId],
        set: { tokenHash: hash(secret), createdAt: new Date(), lastUsedAt: null },
      });
    return `${orgId}.${secret}`;
  });
}

export async function removeMyCalendarLink(db: Db, actor: Actor, orgId: string): Promise<void> {
  await withTenant(db, { orgId, userId: actor.userId }, (tx) =>
    tx
      .delete(calendarFeeds)
      .where(and(eq(calendarFeeds.orgId, orgId), eq(calendarFeeds.userId, actor.userId))),
  );
}

/**
 * The .ics for a link, or null when the link isn't valid (any more). `baseUrl` makes the links
 * back to the app, e.g. "https://onbusinessdesk.com".
 */
export async function calendarFeedFor(
  db: Db,
  token: string,
  baseUrl: string,
  now = new Date(),
): Promise<{ ics: string } | null> {
  const m = /^([0-9a-f-]{36})\.([A-Za-z0-9_-]{20,64})$/.exec(token);
  if (!m) return null;
  const [, orgId, secret] = m as unknown as [string, string, string];

  const owner = await withTenant(db, { orgId, userId: SYSTEM_USER }, async (tx) => {
    const [row] = await tx
      .select({
        id: calendarFeeds.id,
        userId: calendarFeeds.userId,
        email: users.email,
        name: users.fullName,
        lastUsedAt: calendarFeeds.lastUsedAt,
        orgName: organizations.name,
      })
      .from(calendarFeeds)
      .innerJoin(users, eq(users.id, calendarFeeds.userId))
      .innerJoin(organizations, eq(organizations.id, calendarFeeds.orgId))
      .where(and(eq(calendarFeeds.orgId, orgId), eq(calendarFeeds.tokenHash, hash(secret))));
    if (row && (!row.lastUsedAt || now.getTime() - row.lastUsedAt.getTime() > 3_600_000))
      await tx
        .update(calendarFeeds)
        .set({ lastUsedAt: sql`now()` })
        .where(eq(calendarFeeds.id, row.id));
    return row ?? null;
  });
  if (!owner) return null;

  const actor: Actor = { userId: owner.userId, email: owner.email, name: owner.name };
  const today = dateIn(now, "Asia/Colombo");
  let feed;
  try {
    feed = await getCalendar(db, actor, orgId, {
      from: addDays(today, -14),
      to: addDays(today, 85),
      kinds: ["event", "task", "holiday"],
      mine: true,
    });
  } catch (e) {
    // no longer in the business, or can't see the calendar: the link stops working
    if (e instanceof AppError) return null;
    throw e;
  }

  const entries: FeedEntry[] = [];
  for (const it of feed.items) {
    if (it.kind === "task" && it.done) continue;
    const first = it.days[0]!;
    const last = it.days.at(-1)!;
    const base = {
      uid: `${it.key}@onbusinessdesk.com`,
      title: it.kind === "task" ? `Due: ${it.title}` : it.title,
      description: it.sub,
      url: it.href.startsWith("/") ? `${baseUrl}${it.href}` : null,
    };
    if (it.allDay || !it.start || !it.end)
      entries.push({ ...base, allDay: true, firstDay: first, lastDay: last });
    else
      entries.push({
        ...base,
        allDay: false,
        startsAt: zonedTime(first, it.start, feed.timeZone),
        endsAt: zonedTime(last, it.end, feed.timeZone),
      });
  }
  return { ics: feedIcs(owner.orgName, entries, now) };
}
