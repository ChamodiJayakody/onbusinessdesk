import { getFinanceDashboard, getHomeSummary, listPayments } from "@obd/application";
import { greeting, HomeView, type QuickAction } from "@/components/home/home-view";
import { todayIn } from "@/lib/labels";
import { monthRange } from "@/lib/money";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

export default async function HomePage() {
  const { actor, org, access } = await requireActiveOrg();
  const today = todayIn();
  const month = today.slice(0, 7);
  const db = getDb();
  const may = (p: keyof typeof access.permissions) => Boolean(access.permissions[p]);

  // each part only when the person's role covers it
  const [s, finance, payments] = await Promise.all([
    getHomeSummary(db, actor, org.id, today),
    may("finance.dashboard.read") ? getFinanceDashboard(db, actor, org.id, { month, today }) : null,
    may("finance.payment.read") ? listPayments(db, actor, org.id, monthRange(month)) : null,
  ]);
  const actions = (
    [
      ["invoice", "finance.invoice.create"],
      ["project", "project.project.create"],
      ["expense", "finance.expense.create"],
      ["client", "crm.contact.create"],
    ] as const
  )
    .filter(([, permission]) => may(permission))
    .map(([action]) => action as QuickAction);

  return (
    <HomeView
      s={s}
      finance={finance}
      recent={payments?.payments.filter((p) => !p.reversed).slice(0, 3) ?? []}
      hasPayments={payments !== null}
      actionsAllowed={actions}
      today={today}
      hello={greeting()}
    />
  );
}
