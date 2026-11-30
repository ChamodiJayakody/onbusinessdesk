import { organizations, withTenant, type Db } from "@obd/db";
import { planFor, storageLimitFor, type Plan } from "@obd/domain";
import { eq } from "drizzle-orm";
import { authorize } from "./authorization";
import { storageUsed } from "./files";
import { seatsUsed } from "./invitations";
import type { Actor } from "./organizations";

export type BillingOverview = {
  plan: Plan;
  /** Seats this business may use (the plan's seats, or a limit set by the platform operator). */
  seatLimit: number;
  /** Active members + pending invitations (an invitation holds a seat until it expires). */
  seatsUsed: number;
  storageUsedBytes: number;
  storageLimitBytes: number;
};

/**
 * The billing page's numbers. Read-only for now: changing plan, buying seats and AI credit top-ups
 * need a payment provider (Blueprint BL-02…05), which isn't chosen yet.
 */
export async function getBillingOverview(
  db: Db,
  actor: Actor,
  orgId: string,
): Promise<BillingOverview> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "billing.plan.read");
    const [org] = await tx
      .select({ planKey: organizations.planKey, seatLimit: organizations.seatLimit })
      .from(organizations)
      .where(eq(organizations.id, orgId));
    const planKey = org?.planKey ?? "starter";
    return {
      plan: planFor(planKey),
      seatLimit: org?.seatLimit ?? planFor(planKey).seats,
      seatsUsed: await seatsUsed(tx, orgId),
      storageUsedBytes: await storageUsed(tx, orgId),
      storageLimitBytes: storageLimitFor(planKey),
    };
  });
}
