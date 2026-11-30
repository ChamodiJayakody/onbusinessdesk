import "server-only";
import { createDb, type Db } from "@obd/db";
import { requireEnv } from "@/lib/env";

// One connection pool per server process. Kept on globalThis so dev hot-reload doesn't open new pools.
const g = globalThis as unknown as { __obdDb?: Db };

export function getDb(): Db {
  if (!g.__obdDb) g.__obdDb = createDb(requireEnv("DATABASE_URL_APP")).db;
  return g.__obdDb;
}
