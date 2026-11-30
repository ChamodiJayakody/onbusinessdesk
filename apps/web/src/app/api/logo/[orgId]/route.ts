import { getOrganizationForMember } from "@obd/application";
import { getDb } from "@/server/db";
import { requireActor } from "@/server/session";

const PREFIX = "data:image/png;base64,";

/** A business's logo as a PNG. Only people who belong to that business can fetch it. */
export async function GET(_req: Request, ctx: { params: Promise<{ orgId: string }> }) {
  const actor = await requireActor();
  const { orgId } = await ctx.params;
  const org = await getOrganizationForMember(getDb(), actor, orgId);
  const logo = org?.branding.logoPng;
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
