"use server";

import { updateMyProfile } from "@obd/application";
import { submit } from "@/server/action";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

export async function updateProfileAction(formData: FormData) {
  const { actor } = await requireActiveOrg();
  await submit(() => updateMyProfile(getDb(), actor, { fullName: formData.get("fullName") }), {
    ok: "/dashboard/profile?saved=1",
    error: "/dashboard/profile",
  });
}
