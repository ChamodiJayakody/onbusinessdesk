import "server-only";
import { deliverDue, runDailyChecks } from "@obd/application";
import { after } from "next/server";
import { cache } from "react";
import { getDb } from "./db";
import { todayIn } from "@/lib/labels";

/**
 * Sends a business's waiting webhook deliveries once the response has gone out, so nobody waits
 * for another system. Runs at most once per request; failures are retried on later visits.
 */
export const sendWebhooksAfterResponse = cache((orgId: string) => {
  after(async () => {
    try {
      await deliverDue(getDb(), orgId);
    } catch (e) {
      console.error("webhook delivery failed", e);
    }
  });
});

/**
 * Once a day per business, the first visit after midnight (Sri Lanka time) runs the daily checks
 * (overdue invoices, work due today, low stock) after the response, so the bell has them.
 */
const checkedOn = new Map<string, string>(); // this server's memory: skips the database once done
export const dailyChecksAfterResponse = cache((orgId: string) => {
  const today = todayIn();
  if (checkedOn.get(orgId) === today) return;
  after(async () => {
    try {
      await runDailyChecks(getDb(), orgId, today);
      checkedOn.set(orgId, today);
    } catch (e) {
      console.error("daily checks failed", e);
    }
  });
});
