/** Reads a required environment variable at request time (not at build time). */
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set (see apps/web/.env.example)`);
  return value;
}

export const supabaseUrl = () => requireEnv("NEXT_PUBLIC_SUPABASE_URL");
export const supabaseKey = () => requireEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
/**
 * The public address of the app, used in invitation links and sign-up emails. Set NEXT_PUBLIC_SITE_URL
 * for a real domain; on Render the app's own address (RENDER_EXTERNAL_URL) is used until then.
 */
export const siteUrl = () =>
  process.env.NEXT_PUBLIC_SITE_URL ?? process.env.RENDER_EXTERNAL_URL ?? "http://localhost:3000";
