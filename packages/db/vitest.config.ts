import "dotenv/config";
import { defineConfig } from "vitest/config";

// 60s per test: the dev database is in Mumbai, and some tests make hundreds of round trips.
export default defineConfig({
  test: { fileParallelism: false, testTimeout: 60_000 },
});
