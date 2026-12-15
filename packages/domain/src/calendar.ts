import { addDays, dateIn, weekStart } from "./time";

/**
 * Calendar rules: local wall-clock times in the business's time zone ↔ instants, the month grid,
 * and .ics files. Pure functions; no database.
 */

/** "HH:MM" in a time zone, for an instant. */
export const timeIn = (when: Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(when);

/** How far a time zone is ahead of UTC at an instant, in minutes (Colombo: +330). */
function offsetMinutes(when: Date, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(when)
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return Math.round((asUtc - when.getTime()) / 60000);
}

/** The instant of a wall-clock date and time in a time zone: 2026-12-07 10:00 Colombo → 04:30Z. */
export function zonedTime(date: string, time: string, timeZone: string): Date {
  const guess = new Date(`${date}T${time}:00Z`);
  const first = new Date(guess.getTime() - offsetMinutes(guess, timeZone) * 60000);
  // a second pass settles days when the offset changes (summer time)
  return new Date(guess.getTime() - offsetMinutes(first, timeZone) * 60000);
}

export const isTime = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** "2026-12" → the 42 days (6 weeks, Monday first) a month view shows. */
export function monthGrid(month: string): string[] {
  const first = weekStart(`${month}-01`);
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
}

export const isMonth = (v: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

/** "2026-12" + 1 → "2027-01". */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

/** The days an event covers, in the business's time zone (an all-day event's end is inclusive). */
export function eventDays(
  startsAt: Date,
  endsAt: Date,
  timeZone: string,
  allDay = false,
): string[] {
  const first = dateIn(startsAt, timeZone);
  // a timed event ending exactly at midnight doesn't spill into the next day
  const lastInstant =
    !allDay && endsAt.getTime() > startsAt.getTime() ? new Date(endsAt.getTime() - 1) : endsAt;
  const last = dateIn(lastInstant, timeZone);
  const days: string[] = [];
  for (let d = first; d <= last && days.length < 62; d = addDays(d, 1)) days.push(d);
  return days.length ? days : [first];
}

const icsText = (v: string) =>
  v.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const icsStamp = (d: Date) =>
  d
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
const icsDate = (iso: string) => iso.replace(/-/g, "");
/** Lines longer than 75 bytes are folded, as the .ics format requires. */
const fold = (line: string) => {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 74) {
    out.push(rest.slice(0, 74));
    rest = ` ${rest.slice(74)}`;
  }
  out.push(rest);
  return out.join("\r\n");
};

/** An .ics file for one event, so people can add it to Google, Outlook or Apple calendars. */
export function eventIcs(e: {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  startsAt: Date;
  endsAt: Date;
  allDay: boolean;
  timeZone: string;
  updatedAt: Date;
}): string {
  const when = e.allDay
    ? [
        `DTSTART;VALUE=DATE:${icsDate(dateIn(e.startsAt, e.timeZone))}`,
        `DTEND;VALUE=DATE:${icsDate(addDays(dateIn(e.endsAt, e.timeZone), 1))}`,
      ]
    : [`DTSTART:${icsStamp(e.startsAt)}`, `DTEND:${icsStamp(e.endsAt)}`];
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//onbusinessdesk//Calendar//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${e.id}@onbusinessdesk.com`,
    `DTSTAMP:${icsStamp(e.updatedAt)}`,
    ...when,
    `SUMMARY:${icsText(e.title)}`,
    ...(e.location ? [`LOCATION:${icsText(e.location)}`] : []),
    ...(e.description ? [`DESCRIPTION:${icsText(e.description)}`] : []),
    "END:VEVENT",
    "END:VCALENDAR",
  ]
    .map(fold)
    .join("\r\n")
    .concat("\r\n");
}

/** One entry in a calendar feed: all-day (dates, end inclusive) or timed (instants). */
export type FeedEntry = {
  uid: string;
  title: string;
  description?: string | null;
  location?: string | null;
  url?: string | null;
} & (
  | { allDay: true; firstDay: string; lastDay: string }
  | { allDay: false; startsAt: Date; endsAt: Date }
);

/**
 * A whole calendar as one .ics file: what Google, Apple and Outlook read from a subscription link
 * ("From URL"). They fetch it again by themselves every few hours.
 */
export function feedIcs(name: string, entries: FeedEntry[], stamp: Date): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//onbusinessdesk//Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsText(name)}`,
    // a hint for how often to fetch it again (Google decides for itself)
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
  ];
  for (const e of entries) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.uid}`,
      `DTSTAMP:${icsStamp(stamp)}`,
      ...(e.allDay
        ? [
            `DTSTART;VALUE=DATE:${icsDate(e.firstDay)}`,
            `DTEND;VALUE=DATE:${icsDate(addDays(e.lastDay, 1))}`,
            "TRANSP:TRANSPARENT",
          ]
        : [`DTSTART:${icsStamp(e.startsAt)}`, `DTEND:${icsStamp(e.endsAt)}`]),
      `SUMMARY:${icsText(e.title)}`,
      ...(e.location ? [`LOCATION:${icsText(e.location)}`] : []),
      ...(e.description ? [`DESCRIPTION:${icsText(e.description)}`] : []),
      ...(e.url ? [`URL:${e.url}`] : []),
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n").concat("\r\n");
}
