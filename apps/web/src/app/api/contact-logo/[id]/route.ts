import { AppError, getContactLogo } from "@obd/application";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

const PREFIX = "data:image/png;base64,";

/** A client's logo as a PNG, only for people in this business who can see that client. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { actor, org } = await requireActiveOrg();
  const { id } = await ctx.params;
  let logo: string | null = null;
  try {
    logo = await getContactLogo(getDb(), actor, org.id, id);
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
  }
  if (!logo?.startsWith(PREFIX)) return new Response(null, { status: 404 });
  return new Response(Buffer.from(logo.slice(PREFIX.length), "base64"), {
    headers: {
      "Content-Type": "image/png",
      // the URL carries a version, so a changed logo is a new URL
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
