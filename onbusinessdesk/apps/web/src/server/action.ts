import "server-only";
import { AppError } from "@obd/application";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

/**
 * Runs a use case from a form. If it is refused (AppError), goes back to `errorPath` with the
 * message; otherwise goes to `okPath` (or to the path the use case returns).
 */
export async function submit(
  run: () => Promise<string | void>,
  paths: { ok: string; error: string },
): Promise<never> {
  let target = paths.ok;
  try {
    target = (await run()) ?? paths.ok;
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    const sep = paths.error.includes("?") ? "&" : "?";
    redirect(`${paths.error}${sep}error=${encodeURIComponent(e.message)}`);
  }
  revalidatePath("/dashboard", "layout");
  redirect(target);
}
