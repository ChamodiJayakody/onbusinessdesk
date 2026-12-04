import { sql } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Db = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Connects as the restricted app role (obd_app). RLS applies to every query.
 * prepare:false is required for Supabase's transaction pooler (port 6543).
 */
export function createDb(url: string, opts: { max?: number } = {}) {
  const client = postgres(url, { prepare: false, max: opts.max ?? 10 });
  return { db: drizzle(client, { schema }), close: () => client.end() };
}

export type TenantContext = { orgId: string | null; userId: string };

/**
 * Runs fn inside a transaction with the tenant context set.
 * set_config(..., true) is the parameter-safe form of SET LOCAL: it lasts only for this transaction,
 * so pooled connections never leak one tenant's context into another request.
 */
export async function withTenant<T>(db: Db, ctx: TenantContext, fn: (tx: Tx) => Promise<T>) {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('app.org_id', ${ctx.orgId ?? ""}, true), set_config('app.user_id', ${ctx.userId}, true)`,
    );
    return fn(tx);
  });
}

/**
 * Switches the business (org) for the rest of the current transaction. Used when one transaction
 * first reads the person's own businesses (no org yet) and then works inside the chosen one.
 */
export async function setTenantOrg(tx: Tx, orgId: string) {
  await tx.execute(sql`select set_config('app.org_id', ${orgId}, true)`);
}
