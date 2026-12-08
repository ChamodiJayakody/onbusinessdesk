/**
 * Team celebrations for the home page: birthdays (for people who chose to share theirs) and work
 * anniversaries, from yesterday to a week ahead. Pure functions; no database.
 */

export type Celebration = {
  userId: string;
  name: string;
  kind: "birthday" | "anniversary";
  /** The day it falls on (this year's, YYYY-MM-DD). */
  date: string;
  /** -1 = yesterday, 0 = today, 3 = in three days. */
  daysAway: number;
  /** For anniversaries: how many years. */
  years: number | null;
};

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const pad = (n: number) => String(n).padStart(2, "0");

/** The date a month/day falls on in a year (29 Feb becomes 28 Feb in other years). */
function onYear(year: number, month: number, day: number) {
  const d = month === 2 && day === 29 && !isLeap(year) ? 28 : day;
  return `${year}-${pad(month)}-${pad(d)}`;
}

const dayGap = (a: string, b: string) =>
  Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);

/** The nearest occurrence of a month/day around `today` (looks at last, this and next year). */
function nearest(today: string, month: number, day: number) {
  const y = Number(today.slice(0, 4));
  return [y - 1, y, y + 1]
    .map((year) => ({ year, date: onYear(year, month, day) }))
    .map((o) => ({ ...o, away: dayGap(o.date, today) }))
    .sort((a, b) => Math.abs(a.away) - Math.abs(b.away) || b.away - a.away)[0]!;
}

export function upcomingCelebrations(
  today: string,
  people: {
    userId: string;
    name: string;
    birthMonth: number | null;
    birthDay: number | null;
    joinedOn: string | null;
  }[],
  from = -1,
  to = 7,
): Celebration[] {
  const out: Celebration[] = [];
  for (const p of people) {
    if (p.birthMonth && p.birthDay) {
      const n = nearest(today, p.birthMonth, p.birthDay);
      if (n.away >= from && n.away <= to)
        out.push({
          userId: p.userId,
          name: p.name,
          kind: "birthday",
          date: n.date,
          daysAway: n.away,
          years: null,
        });
    }
    if (p.joinedOn) {
      const n = nearest(today, Number(p.joinedOn.slice(5, 7)), Number(p.joinedOn.slice(8, 10)));
      const years = n.year - Number(p.joinedOn.slice(0, 4));
      if (years >= 1 && n.away >= from && n.away <= to)
        out.push({
          userId: p.userId,
          name: p.name,
          kind: "anniversary",
          date: n.date,
          daysAway: n.away,
          years,
        });
    }
  }
  return out.sort((a, b) => a.daysAway - b.daysAway || a.name.localeCompare(b.name));
}

/** "Today", "Yesterday", "Tomorrow", "In 3 days", "3 days ago". */
export function whenLabel(daysAway: number) {
  if (daysAway === 0) return "Today";
  if (daysAway === -1) return "Yesterday";
  if (daysAway === 1) return "Tomorrow";
  return daysAway > 0 ? `In ${daysAway} days` : `${-daysAway} days ago`;
}
