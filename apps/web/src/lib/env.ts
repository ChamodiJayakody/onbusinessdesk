/** Reads a required environment variable at request time (not at build time). */
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set (see apps/web/.env.example)`);
  return value;
}

export const supabaseUrl = () => requireEnv("NEXT_PUBLIC_SUPABASE_URL");
export const supabaseKey = () => requireEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
/**
 * The public address of the app, used in invitation links and emails. Set NEXT_PUBLIC_SITE_URL for a
 * real domain; until then the host's own address is used (Vercel: the production address such as
 * onbusinessdesk.vercel.app; Netlify: URL).
 */
export const siteUrl = () => {
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return (
    process.env.NEXT_PUBLIC_SITE_URL ??
    (vercel ? `https://${vercel}` : undefined) ??
    process.env.URL ??
    "http://localhost:3000"
  ).replace(/\/+$/, "");
};
