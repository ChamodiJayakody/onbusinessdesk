/**
 * DELETES EVERY BUSINESS in the database, with everything in it: clients, projects, tasks,
 * invoices, payments, stock, chat, files' records, leave, notifications, invitations. People's
 * sign-in accounts are KEPT (they can sign in and will see "set up a business"); the demo
 * placeholder people are removed. This cannot be undone.
 *
 *   pnpm --filter @obd/application reset:all                         shows what would go
 *   pnpm --filter @obd/application reset:all --yes-delete-everything  deletes it
 *
 * Then make the demo businesses again with seed:demo. Uploaded files (receipts, project files)
 * stay in Supabase Storage: empty the "obd-files" bucket there too for a clean start.
 * Uses DATABASE_URL_ADMIN from packages/db/.env, so check it points at the database you mean.
 */
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import postgres from "postgres";
import { deleteBusiness, removeLonelyDemoPeople } from "./demo-cleanup";

config({ path: fileURLToPath(new URL("../../db/.env", import.meta.url)), quiet: true });

const ADMIN = process.env.DATABASE_URL_ADMIN;
if (!ADMIN) {
  console.error("DATABASE_URL_ADMIN must be set in packages/db/.env");
  process.exit(1);
}
const go = process.argv.includes("--yes-delete-everything");

const admin = postgres(ADMIN, { prepare: false, max: 1 });
try {
  const host = new URL(ADMIN.replace(/^postgres(ql)?:/, "http:")).hostname;
  const orgs = await admin<{ id: string; name: string; people: number }[]>`
    select o.id::text, o.name, (select count(*)::int from memberships m where m.org_id = o.id) people
    from organizations o order by o.created_at`;
  const [accounts] = await admin<{ n: number }[]>`
    select count(*)::int n from users where email not like '%@demo.onbusinessdesk.local'`;
  console.log(`Database: ${host}`);
  console.log(`${orgs.length} business${orgs.length === 1 ? "" : "es"}:`);
  for (const o of orgs) console.log(`  - ${o.name} (${o.people} people)`);
  console.log(`${accounts?.n ?? 0} sign-in accounts are kept.`);
  if (!go) {
    console.log("\nNothing deleted. To delete all of the businesses above, run again with");
    console.log("  --yes-delete-everything");
  } else {
    for (const o of orgs) {
      await deleteBusiness(admin, o.id);
      console.log(`Deleted ${o.name}`);
    }
    const people = await removeLonelyDemoPeople(admin);
    // invitations and anything else tied to a business went with it (cascade)
    console.log(
      `\nDone: ${orgs.length} business${orgs.length === 1 ? "" : "es"} and ${people} demo teammate${people === 1 ? "" : "s"} removed.`,
    );
    console.log("Next: pnpm --filter @obd/application seed:demo you@example.com");
  }
} finally {
  await admin.end();
}
