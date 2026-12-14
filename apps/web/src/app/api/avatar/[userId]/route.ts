import { getTeamPhoto } from "@obd/application";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

const PREFIX = "data:image/png;base64,";

/** A teammate's photo as a PNG, only for people in the same business. */
export async function GET(_req: Request, ctx: { params: Promise<{ userId: string }> }) {
  const { actor, org } = await requireActiveOrg();
  const { userId } = await ctx.params;
  const photo = await getTeamPhoto(getDb(), actor, org.id, userId);
  if (!photo?.startsWith(PREFIX)) return new Response(null, { status: 404 });
  return new Response(Buffer.from(photo.slice(PREFIX.length), "base64"), {
    headers: {
      "Content-Type": "image/png",
      // the page asks with ?v=<version>, so a new photo is a new URL
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
