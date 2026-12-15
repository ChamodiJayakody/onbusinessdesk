import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase, type NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgDatabase } from "drizzle-orm/pg-core";
import pg from "pg";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema> & { $client: pg.Pool };
/** What app code gets inside withTenant (or a Drizzle transaction): queries only, no pool. */
export type Tx = PgDatabase<NodePgQueryResultHKT, typeof schema>;

/**
 * The connection's TLS, read from the address's sslmode the way libpq-style tools do, so the
 * same DATABASE_URL works as before: require/prefer encrypt without checking the certificate,
 * verify-ca/verify-full also check it, none or disable don't use TLS.
 */
function connectionOptions(url: string): pg.PoolConfig {
  const u = new URL(url);
  const mode = u.searchParams.get("sslmode");
  u.searchParams.delete("sslmode");
  const ssl =
    !mode || mode === "disable" || mode === "allow"
      ? undefined
      : mode === "verify-full" || mode === "verify-ca"
        ? { rejectUnauthorized: true }
        : { rejectUnauthorized: false };
  return { connectionString: u.toString(), ssl };
}

/**
 * Connects as the restricted app role (obd_app). RLS applies to every query.
 *
 * Driver: node-postgres (`pg`). It sends each query's parse, bind and execute steps together, so a
 * query costs ONE round trip to the database. (postgres.js, used before, first asked the server
 * for the parameter types and waited: two round trips per query, which doubled every page's time
 * when the database is far away.) Unnamed statements only, so Supabase's transaction pooler
 * (port 6543) works.
 */
export function createDb(url: string, opts: { max?: number } = {}) {
  const pool = new pg.Pool({
    ...connectionOptions(url),
    max: opts.max ?? 10,
    idleTimeoutMillis: 30_000,
  });
  // an idle connection the server closed: drop it, don't crash the process
  pool.on("error", () => undefined);
  return { db: drizzle(pool, { schema }), close: () => pool.end() };
}

export type TenantContext = { orgId: string | null; userId: string };

/**
 * Runs fn inside a transaction with the tenant context set.
 * set_config(..., true) is the parameter-safe form of SET LOCAL: it lasts only for this transaction,
 * so pooled connections never leak one tenant's context into another request.
 *
 * Speed: "begin" and both set_config calls go in ONE round trip (a single simple query; the two
 * values are escaped by the driver, as there can be no parameters in it), then fn's queries, then
 * "commit". If anything fails, the transaction is rolled back and the error rethrown.
 */
export async function withTenant<T>(db: Db, ctx: TenantContext, fn: (tx: Tx) => Promise<T>) {
  const client = await db.$client.connect();
  let broken = false;
  try {
    const org = client.escapeLiteral(ctx.orgId ?? "");
    const user = client.escapeLiteral(ctx.userId);
    await client.query(
      `begin; select set_config('app.org_id', ${org}, true), set_config('app.user_id', ${user}, true)`,
    );
    try {
      const result = await fn(drizzle(serial(client), { schema }));
      await client.query("commit");
      return result;
    } catch (e) {
      await client.query("rollback").catch(() => {
        broken = true;
      });
      throw e;
    }
  } finally {
    // a connection whose rollback failed (network, timeout) is thrown away, not reused
    client.release(broken);
  }
}

/**
 * One connection runs one query at a time. App code sometimes starts several queries together on
 * the same transaction (Promise.all); this lines them up in order, as pg itself no longer will.
 */
function serial(client: pg.PoolClient): pg.PoolClient {
  let last: Promise<unknown> = Promise.resolve();
  const wrapped = Object.create(client) as pg.PoolClient;
  wrapped.query = ((...args: Parameters<pg.PoolClient["query"]>) => {
    const run = last.then(() => (client.query as (...a: unknown[]) => Promise<unknown>)(...args));
    last = run.catch(() => undefined);
    return run;
  }) as pg.PoolClient["query"];
  return wrapped;
}

/**
 * Switches the business (org) for the rest of the current transaction. Used when one transaction
 * first reads the person's own businesses (no org yet) and then works inside the chosen one.
 */
export async function setTenantOrg(tx: Tx, orgId: string) {
  await tx.execute(sql`select set_config('app.org_id', ${orgId}, true)`);
}
