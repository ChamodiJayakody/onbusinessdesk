import { getBillingOverview } from "@obd/application";
import { notFound } from "next/navigation";
import { BillingView } from "@/components/billing/billing-view";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

export default async function BillingPage() {
  const { actor, org, access } = await requireActiveOrg();
  if (!access.permissions["billing.plan.read"]) notFound();
  const billing = await getBillingOverview(getDb(), actor, org.id);
  return <BillingView billing={billing} />;
}
