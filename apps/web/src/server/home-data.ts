import "server-only";
import {
  getFinanceDashboard,
  getHomeSummary,
  leaveAtAGlance,
  myFollowUpsDue,
  myOnboardingLeft,
  myWeekMinutes,
  eventsOnDay,
  getCounter,
  getInventory,
  type Access,
  type Actor,
} from "@obd/application";
import { sellsProducts, sellsServices, type Offering } from "@obd/domain";
import { greeting, type QuickAction, type ShopToday } from "@/components/home/home-view";
import { todayIn } from "@/lib/labels";
import { getDb } from "./db";

/**
 * Everything the home page shows for one business, limited to what this person's role covers.
 * Used by the home page itself and by the business picker's small previews.
 */
export async function loadHomeData(
  actor: Actor,
  orgId: string,
  access: Access,
  offering: Offering = "both",
) {
  const today = todayIn();
  const month = today.slice(0, 7);
  const db = getDb();
  const may = (p: keyof typeof access.permissions) => Boolean(access.permissions[p]);

  const shopOn = sellsProducts(offering);
  const [s, finance, weekMinutes, day, leave, followUps, onboarding, counter, stock] =
    await Promise.all([
      getHomeSummary(db, actor, orgId, today),
      may("finance.dashboard.read")
        ? getFinanceDashboard(db, actor, orgId, { month, today })
        : null,
      may("project.task.read") ? myWeekMinutes(db, actor, orgId) : null,
      may("project.task.read") ? eventsOnDay(db, actor, orgId).catch(() => null) : null,
      leaveAtAGlance(db, actor, orgId).catch(() => null),
      myFollowUpsDue(db, actor, orgId).catch(() => null),
      myOnboardingLeft(db, actor, orgId).catch(() => 0),
      shopOn && may("sales.sale.record") ? getCounter(db, actor, orgId, today) : null,
      shopOn && may("logistics.stock.read") ? getInventory(db, actor, orgId) : null,
    ]);
  // the shop at a glance: today's takings and best sellers, and what's running out
  const shop: ShopToday | null =
    counter || stock
      ? {
          currency: counter?.currency ?? stock!.currency,
          takings: counter?.todayTotal ?? null,
          items: counter?.todayItems ?? null,
          top: (counter?.products ?? [])
            .filter((p) => p.soldToday > 0)
            .sort((a, b) => b.soldToday - a.soldToday)
            .slice(0, 3)
            .map((p) => ({ name: p.name, sold: p.soldToday })),
          short: (stock?.products ?? [])
            .filter((p) => p.state === "low" || p.state === "out")
            .sort((a, b) => a.onHand - b.onHand)
            .slice(0, 4)
            .map((p) => ({ name: p.name, left: p.onHand, unit: p.unit })),
          low: stock?.low ?? 0,
          out: stock?.out ?? 0,
        }
      : null;
  const actionsAllowed = (
    [
      ["sale", "sales.sale.record"],
      ["stock", "logistics.stock.manage"],
      ["invoice", "finance.invoice.create"],
      ["project", "project.project.create"],
      ["expense", "finance.expense.create"],
      ["client", "crm.contact.create"],
    ] as const
  )
    .filter(([, permission]) => may(permission))
    .filter(([action]) =>
      action === "sale" || action === "stock"
        ? shopOn
        : action === "project"
          ? sellsServices(offering)
          : true,
    )
    .map(([action]) => action as QuickAction);

  return {
    s,
    finance,
    weekMinutes,
    day,
    leave,
    followUps,
    onboarding,
    offering,
    shop,
    roleKey: access.roleKey,
    actionsAllowed,
    today,
    hello: greeting(),
  };
}
