import "server-only";
import {
  getCalendar,
  getFinanceDashboard,
  getHomeSummary,
  myWeekMinutes,
  teamCelebrations,
  upcomingEvents,
  type Access,
  type Actor,
} from "@obd/application";
import { monthGrid } from "@obd/domain";
import { greeting, type QuickAction } from "@/components/home/home-view";
import { todayIn } from "@/lib/labels";
import { getDb } from "./db";

/**
 * Everything the home page shows for one business, limited to what this person's role covers.
 * Used by the home page itself and by the business picker's small previews.
 */
export async function loadHomeData(actor: Actor, orgId: string, access: Access) {
  const today = todayIn();
  const month = today.slice(0, 7);
  const db = getDb();
  const may = (p: keyof typeof access.permissions) => Boolean(access.permissions[p]);

  const grid = monthGrid(month);
  const [s, finance, weekMinutes, events, calendar, team] = await Promise.all([
    getHomeSummary(db, actor, orgId, today),
    may("finance.dashboard.read") ? getFinanceDashboard(db, actor, orgId, { month, today }) : null,
    may("project.task.read") ? myWeekMinutes(db, actor, orgId) : null,
    may("project.task.read") ? upcomingEvents(db, actor, orgId, 5) : null,
    may("project.task.read")
      ? getCalendar(db, actor, orgId, { from: grid[0]!, to: grid[41]! }).catch(() => null)
      : null,
    teamCelebrations(db, actor, orgId).catch(() => null),
  ]);
  // how many things fall on each day of this month's grid, for the mini calendar's dots
  const busyDays: Record<string, number> = {};
  for (const item of calendar?.items ?? [])
    for (const d of item.days) busyDays[d] = (busyDays[d] ?? 0) + 1;
  const actionsAllowed = (
    [
      ["invoice", "finance.invoice.create"],
      ["project", "project.project.create"],
      ["expense", "finance.expense.create"],
      ["client", "crm.contact.create"],
    ] as const
  )
    .filter(([, permission]) => may(permission))
    .map(([action]) => action as QuickAction);

  return {
    s,
    finance,
    weekMinutes,
    events,
    calendarMonth: calendar ? { month, busyDays } : null,
    celebrations: team?.celebrations ?? null,
    orgName: team?.orgName ?? "",
    meId: actor.userId,
    actionsAllowed,
    today,
    hello: greeting(),
  };
}
