/** Hosting checks this to know the app is up. It answers without touching the database. */
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ ok: true });
}
