import "server-only";
import {
  getFinanceDashboard,
  getHomeSummary,
  leaveAtAGlance,
  myFollowUpsDue,
  myOnboardingLeft,
  myWeekMinutes,
  eventsOnDay,
  type Access,
  type Actor,
} from "@obd/application";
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

  const [s, finance, weekMinutes, day, leave, followUps, onboarding] = await Promise.all([
    getHomeSummary(db, actor, orgId, today),
    may("finance.dashboard.read") ? getFinanceDashboard(db, actor, orgId, { month, today }) : null,
    may("project.task.read") ? myWeekMinutes(db, actor, orgId) : null,
    may("project.task.read") ? eventsOnDay(db, actor, orgId).catch(() => null) : null,
    leaveAtAGlance(db, actor, orgId).catch(() => null),
    myFollowUpsDue(db, actor, orgId).catch(() => null),
    myOnboardingLeft(db, actor, orgId).catch(() => 0),
  ]);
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
    day,
    leave,
    followUps,
    onboarding,
    roleKey: access.roleKey,
    actionsAllowed,
    today,
    hello: greeting(),
  };
}
