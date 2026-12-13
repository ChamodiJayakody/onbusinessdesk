"use server";

import { AppError, createOrganization } from "@obd/application";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { ACTIVE_ORG_COOKIE, requireActor } from "@/server/session";

export async function createOrganizationAction(formData: FormData) {
  const actor = await requireActor();
  let orgId: string;
  try {
    const org = await createOrganization(getDb(), actor, {
      name: formData.get("name"),
      offering: formData.get("offering"),
      logoPng: formData.get("logoPng"),
      primaryColor: formData.get("primaryColor"),
      secondaryColor: formData.get("secondaryColor"),
      departments: formData.getAll("departments"),
    });
    orgId = org.id;
  } catch (e) {
    if (e instanceof AppError) redirect(`/onboarding?error=${encodeURIComponent(e.message)}`);
    // Anything else is a real fault (database, network, timeout). Log what it was so it can be found
    // in the host's function logs, and show a plain message instead of a blank error page.
    const err = e as { name?: string; message?: string; code?: string; cause?: unknown };
    console.error("createOrganization failed", {
      name: err.name,
      code: err.code,
      message: err.message,
      cause: err.cause instanceof Error ? err.cause.message : err.cause,
    });
    redirect(
      `/onboarding?error=${encodeURIComponent("We couldn't create the business just now. Please try again in a moment.")}`,
    );
  }
  (await cookies()).set(ACTIVE_ORG_COOKIE, orgId, { httpOnly: true, sameSite: "lax", path: "/" });
  redirect("/dashboard");
}
