import "dotenv/config";
import { defineConfig } from "drizzle-kit";

// Migrations run as the database owner (Supabase "postgres" user), never as the app role.
const url = process.env.DATABASE_URL_ADMIN;
if (!url) throw new Error("DATABASE_URL_ADMIN is not set (see packages/db/.env.example)");

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema.ts",
  out: "./migrations",
  dbCredentials: { url },
  strict: true,
  verbose: true,
});
