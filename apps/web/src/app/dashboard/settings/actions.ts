"use server";

import { AppError, renameOrganization, updateBranding } from "@obd/application";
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

async function brandingChange(input: Record<string, unknown>, tab: string) {
  const { actor, org } = await requireActiveOrg();
  try {
    await updateBranding(getDb(), actor, org.id, input);
  } catch (e) {
    if (e instanceof AppError)
      redirect(`/dashboard/settings?tab=${tab}&error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  revalidatePath("/dashboard", "layout");
  redirect(`/dashboard/settings?tab=${tab}&message=Saved`);
}

export async function updateBrandAction(formData: FormData) {
  const mode = String(formData.get("logoMode") ?? "keep");
  await brandingChange(
    {
      primaryColor: formData.get("primaryColor"),
      secondaryColor: formData.get("secondaryColor"),
      ...(mode === "replace" ? { logoPng: formData.get("logoPng") } : {}),
      ...(mode === "remove" ? { logoPng: null } : {}),
    },
    "brand",
  );
}

/** Switch departments on or off as the business grows. Switching off only hides the pages. */
export async function updateDepartmentsAction(formData: FormData) {
  await brandingChange({ departments: formData.getAll("departments").map(String) }, "departments");
}
