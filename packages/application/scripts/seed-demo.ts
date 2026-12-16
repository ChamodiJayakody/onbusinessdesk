/**
 * Makes the three demo businesses, each full of realistic sample data, so every page can be shown:
 *
 *   Lakpura Hardware (demo)        sells PRODUCTS   (shop: till, stock, suppliers, trade invoices)
 *   Blue Lotus Digital (demo)      sells SERVICES   (agency: projects, tasks, time, deals)
 *   Island Print & Design (demo)   sells BOTH       (print shop: counter sales and client jobs)
 *
 *   pnpm --filter @obd/application seed:demo you@example.com
 *   pnpm --filter @obd/application seed:demo you@example.com --only products   (or services, both)
 *
 * `you@example.com` must already have an account (sign up on the site first). You become the
 * Owner of each. Running it again REPLACES your old demo businesses with fresh ones (only demo
 * businesses are removed; see demo-cleanup.ts). The demo teammates are placeholders: they can't
 * sign in, and are never emailed.
 *
 * Uses DATABASE_URL_APP (the app's restricted role, so every rule and check applies) and
 * DATABASE_URL_ADMIN (to look up your account, give the demos more seats and back-date a few
 * things), from packages/db/.env.
 */
import { fileURLToPath } from "node:url";
import { createDb } from "@obd/db";
import { config } from "dotenv";
import postgres from "postgres";
import type { Actor } from "../src/index";
import { removeDemoBusinesses } from "./demo-cleanup";
import { BOTH_NAME, seedBoth } from "./seed-both";
import { PRODUCTS_NAME, seedProducts } from "./seed-products";
import { SERVICES_NAME, seedServices } from "./seed-services";

// fileURLToPath (not .pathname) so the path also works on Windows ("E:\\...")
config({ path: fileURLToPath(new URL("../../db/.env", import.meta.url)), quiet: true });

const email = process.argv[2]?.trim().toLowerCase() ?? "";
const onlyAt = process.argv.indexOf("--only");
const only = onlyAt > 0 ? process.argv[onlyAt + 1] : undefined;
if (!email.includes("@") || (only && !["products", "services", "both"].includes(only))) {
  console.error(
    "Usage: pnpm --filter @obd/application seed:demo you@example.com [--only products|services|both]",
  );
  process.exit(1);
}
const APP = process.env.DATABASE_URL_APP;
const ADMIN = process.env.DATABASE_URL_ADMIN;
if (!APP || !ADMIN) {
  console.error("DATABASE_URL_APP and DATABASE_URL_ADMIN must be set in packages/db/.env");
  process.exit(1);
}

/** Dates relative to today, so the demo always looks current. */
const day = (offset: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

async function findAccount(sql: postgres.Sql): Promise<Actor> {
  // Supabase keeps accounts in auth.users; a plain Postgres (tests, local) only has our users table.
  const [check] = await sql<
    { hasAuth: boolean }[]
  >`select exists (select 1 from information_schema.tables where table_schema = 'auth' and table_name = 'users') as "hasAuth"`;
  const rows = check?.hasAuth
    ? await sql<{ id: string; email: string; name: string | null }[]>`
        select id::text, email, raw_user_meta_data->>'full_name' as name
        from auth.users where lower(email) = ${email} limit 1`
    : await sql<{ id: string; email: string; name: string | null }[]>`
        select id::text, email, full_name as name from users where lower(email) = ${email} limit 1`;
  const row = rows[0];
  if (!row) {
    console.error(`No account for ${email}. Sign up on the site first, then run this again.`);
    process.exit(1);
  }
  return { userId: row.id, email: row.email, name: row.name };
}

async function main() {
  const admin = postgres(ADMIN!, { prepare: false, max: 1 });
  const { db, close } = createDb(APP!, { max: 4 });
  try {
    const owner = await findAccount(admin);
    if (!only) {
      const removed = await removeDemoBusinesses(admin, owner.userId);
      if (removed) console.log(`Removed ${removed} old demo business${removed === 1 ? "" : "es"}.`);
    }
    const plan = [
      ["products", PRODUCTS_NAME, seedProducts],
      ["services", SERVICES_NAME, seedServices],
      ["both", BOTH_NAME, seedBoth],
    ] as const;
    for (const [key, name, seed] of plan) {
      if (only && only !== key) continue;
      if (only) {
        // replace just this one
        const [old] = await admin<{ id: string }[]>`
          select o.id::text from organizations o join memberships m on m.org_id = o.id
          where o.name = ${name} and m.user_id = ${owner.userId} and m.role_key = 'owner'`;
        if (old) {
          const { deleteBusiness } = await import("./demo-cleanup");
          await deleteBusiness(admin, old.id);
        }
      }
      console.log(`Creating ${name}…`);
      const started = Date.now();
      await seed(admin, db, owner, day);
      console.log(`  done in ${Math.round((Date.now() - started) / 1000)} s`);
    }
    console.log(
      `Done. Sign in as ${owner.email} and pick one of the demo businesses from the business switcher.`,
    );
  } finally {
    await close();
    await admin.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
