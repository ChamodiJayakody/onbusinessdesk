import "server-only";
import { deliverDue } from "@obd/application";
import { after } from "next/server";
import { cache } from "react";
import { getDb } from "./db";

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
