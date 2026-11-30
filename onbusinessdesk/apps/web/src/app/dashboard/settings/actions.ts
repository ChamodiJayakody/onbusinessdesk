"use server";

import { AppError, renameOrganization } from "@obd/application";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

export async function renameOrganizationAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  try {
    // The use case checks org.settings.update itself. Never rely on the hidden form alone.
    await renameOrganization(getDb(), actor, org.id, { name: formData.get("name") });
  } catch (e) {
    if (e instanceof AppError)
      redirect(`/dashboard/settings?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard/settings?message=Saved");
}
