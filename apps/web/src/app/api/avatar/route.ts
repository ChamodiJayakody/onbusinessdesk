import { getMyAvatar } from "@obd/application";
import { getDb } from "@/server/db";
import { requireActor } from "@/server/session";

const PREFIX = "data:image/png;base64,";

/** My own profile photo as a PNG. */
export async function GET() {
  const actor = await requireActor();
  const avatar = await getMyAvatar(getDb(), actor);
  if (!avatar?.startsWith(PREFIX)) return new Response(null, { status: 404 });
  return new Response(Buffer.from(avatar.slice(PREFIX.length), "base64"), {
    headers: {
      "Content-Type": "image/png",
      // the page asks with ?v=<version>, so a new photo is a new URL
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
