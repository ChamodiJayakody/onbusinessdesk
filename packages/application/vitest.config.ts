import { config } from "dotenv";
import { defineConfig } from "vitest/config";

// Reuse the database settings from packages/db/.env
config({ path: "../db/.env" });

export default defineConfig({
  test: { fileParallelism: false, testTimeout: 20_000 },
});
