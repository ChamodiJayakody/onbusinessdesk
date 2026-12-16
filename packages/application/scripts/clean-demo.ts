/**
 * Tidies up demo businesses made by seed:demo.
 *
 *   pnpm --filter @obd/application demo:clean you@example.com          keeps the newest one
 *   pnpm --filter @obd/application demo:clean you@example.com --all    removes them all
 *
 * Only the demo businesses (see DEMO_NAMES) that you own and that have no real people in them are
 * removed. Uses DATABASE_URL_ADMIN from packages/db/.env. To remove EVERY business, see reset-all.ts.
 */
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import postgres from "postgres";
import { removeDemoBusinesses } from "./demo-cleanup";

config({ path: fileURLToPath(new URL("../../db/.env", import.meta.url)), quiet: true });

const email = process.argv[2]?.trim().toLowerCase() ?? "";
const all = process.argv.includes("--all");
if (!email.includes("@")) {
  console.error("Usage: pnpm --filter @obd/application demo:clean you@example.com [--all]");
  process.exit(1);
}
const ADMIN = process.env.DATABASE_URL_ADMIN;
if (!ADMIN) {
  console.error("DATABASE_URL_ADMIN must be set in packages/db/.env");
  process.exit(1);
}

const admin = postgres(ADMIN, { prepare: false, max: 1 });
try {
  const [me] = await admin<
    { id: string }[]
  >`select id::text from users where lower(email) = ${email} limit 1`;
  if (!me) {
    console.error(`No account for ${email}.`);
    process.exit(1);
  }
  const removed = await removeDemoBusinesses(admin, me.id, all ? 0 : 1);
  console.log(
    removed === 0
      ? "Nothing to remove."
      : `Removed ${removed} demo business${removed === 1 ? "" : "es"}.${all ? "" : " The newest one is kept."}`,
  );
} finally {
  await admin.end();
}
