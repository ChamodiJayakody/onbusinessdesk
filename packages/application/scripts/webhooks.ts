/**
 * Webhooks for a business, set up by ViuLabs on request (there is no screen for them in the app).
 *
 *   pnpm --filter @obd/application webhooks list   <business id>
 *   pnpm --filter @obd/application webhooks add    <business> <https url> <events> ["name"]
 *   pnpm --filter @obd/application webhooks off    <business> <webhook id>
 *   pnpm --filter @obd/application webhooks on     <business> <webhook id>
 *   pnpm --filter @obd/application webhooks secret <business> <webhook id>   (new secret)
 *   pnpm --filter @obd/application webhooks test   <business> <webhook id>   (queue a ping)
 *   pnpm --filter @obd/application webhooks delete <business> <webhook id>
 *
 * <events> is a comma list: task.created,task.completed,contact.created,payment.recorded,sale.recorded
 * The secret is printed once: give it to whoever runs the other system, privately.
 * Queued messages go out the next time someone uses the business in the app.
 *
 * Uses DATABASE_URL_APP from packages/db/.env (the app's restricted role, so the rules apply).
 */
import { fileURLToPath } from "node:url";
import { createDb, organizations, withTenant } from "@obd/db";
import { config } from "dotenv";
import { eq } from "drizzle-orm";
import {
  createWebhook,
  deleteWebhook,
  listWebhooks,
  rollWebhookSecret,
  sendTestWebhook,
  setWebhookEnabled,
} from "../src/webhooks";

config({ path: fileURLToPath(new URL("../../db/.env", import.meta.url)), quiet: true });
const APP = process.env.DATABASE_URL_APP;
if (!APP) {
  console.error("DATABASE_URL_APP must be set in packages/db/.env");
  process.exit(1);
}

const SYSTEM = "00000000-0000-0000-0000-000000000000";
const [cmd, business, ...rest] = process.argv.slice(2);
const usage = () => {
  console.error("Usage: webhooks <list|add|off|on|secret|test|delete> <business id> [...]");
  process.exit(1);
};
if (!cmd || !business) usage();

const { db, close } = createDb(APP, { max: 1 });

try {
  if (!/^[0-9a-f-]{36}$/i.test(business!))
    throw new Error("Give the business id (the obd_org_id cookie, or organizations.id).");
  const [org] = await withTenant(db, { orgId: business!, userId: SYSTEM }, (tx) =>
    tx
      .select({ id: organizations.id, name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, business!)),
  );
  if (!org) throw new Error(`No business with id ${business}.`);
  const id = rest[0] ?? "";

  switch (cmd) {
    case "list": {
      const rows = await listWebhooks(db, org.id);
      console.log(`${org.name}: ${rows.length} webhook(s)`);
      for (const r of rows) {
        const waiting = r.recent.filter((d) => d.status === "pending").length;
        const failed = r.recent.filter((d) => d.status === "failed").length;
        console.log(
          `- ${r.id} ${r.enabled ? "on " : "off"} ${r.url} [${r.events.join(", ")}]` +
            `${r.description ? ` "${r.description}"` : ""} (recent: ${waiting} waiting, ${failed} failed)`,
        );
        for (const d of r.recent.slice(0, 5))
          console.log(
            `    ${d.createdAt.toISOString()} ${d.eventType} ${d.status}` +
              `${d.lastError ? `: ${d.lastError}` : ""}`,
          );
      }
      break;
    }
    case "add": {
      const [url, events, name] = rest;
      const made = await createWebhook(db, org.id, {
        url,
        events: (events ?? "").split(",").map((e) => e.trim()),
        description: name,
      });
      console.log(`Added ${made.id} for ${org.name}.`);
      console.log(`Secret (shown once): ${made.secret}`);
      break;
    }
    case "off":
    case "on":
      await setWebhookEnabled(db, org.id, id, cmd === "on");
      console.log("Done.");
      break;
    case "secret":
      console.log(
        `New secret (shown once; the old one stops working now): ${await rollWebhookSecret(db, org.id, id)}`,
      );
      break;
    case "test":
      await sendTestWebhook(db, org.id, id);
      console.log("Test queued: it goes out the next time someone uses this business.");
      break;
    case "delete":
      await deleteWebhook(db, org.id, id);
      console.log("Done.");
      break;
    default:
      usage();
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally {
  await close();
}
