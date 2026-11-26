import { AppError, readFile } from "@obd/application";
import { getDb } from "@/server/db";
import { getFileStore } from "@/server/file-store";
import { requireActiveOrg } from "@/server/session";

/** Types the browser may show in a tab; everything else is downloaded. */
const SHOW_INLINE = new Set(["application/pdf", "image/png", "image/jpeg", "image/webp"]);

/**
 * GET /dashboard/files/<id> → the file, after the same permission checks as the page that lists it.
 * The bytes are passed through the app, so storage addresses and keys never reach the browser.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { actor, org } = await requireActiveOrg();
  const store = getFileStore();
  if (!store) return new Response("File storage isn't set up.", { status: 503 });
  const { id } = await params;
  try {
    const file = await readFile(getDb(), store, actor, org.id, id);
    const disposition = SHOW_INLINE.has(file.contentType) ? "inline" : "attachment";
    const asciiName = file.name.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "");
    return new Response(new Blob([file.bytes.slice()]), {
      headers: {
        "Content-Type": file.contentType,
        "Content-Disposition": `${disposition}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        "Content-Length": String(file.bytes.length),
        // never guess a different type, and never run anything inside the file
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof AppError)
      return new Response(e.message, { status: e.code === "FORBIDDEN" ? 403 : 404 });
    throw e;
  }
}
