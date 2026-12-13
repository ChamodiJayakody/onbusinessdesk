import { AppError, getItemImage } from "@obd/application";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

const PREFIX = "data:image/png;base64,";

/** A product's picture as a PNG, for people in this business who see the price list or counter. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { actor, org } = await requireActiveOrg();
  const { id } = await ctx.params;
  let png: string | null = null;
  try {
    png = await getItemImage(getDb(), actor, org.id, id);
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
  }
  if (!png?.startsWith(PREFIX)) return new Response(null, { status: 404 });
  return new Response(Buffer.from(png.slice(PREFIX.length), "base64"), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
