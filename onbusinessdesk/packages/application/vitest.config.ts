import { config } from "dotenv";
import { defineConfig } from "vitest/config";

// Reuse the database settings from packages/db/.env
config({ path: "../db/.env" });

// 60s per test: the dev database is in Mumbai, and some tests make hundreds of round trips.
export default defineConfig({
  test: { fileParallelism: false, testTimeout: 60_000 },
});
