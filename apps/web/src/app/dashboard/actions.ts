"use server";

import { getOrganizationForMember } from "@obd/application";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { ACTIVE_ORG_COOKIE, requireActor } from "@/server/session";

export async function switchOrganization(formData: FormData) {
  const actor = await requireActor();
  const orgId = String(formData.get("orgId") ?? "");
  // Only switch to an org the person really belongs to
  if (await getOrganizationForMember(getDb(), actor, orgId)) {
    (await cookies()).set(ACTIVE_ORG_COOKIE, orgId, { httpOnly: true, sameSite: "lax", path: "/" });
  }
  // where to go after switching (only pages inside the app, never another site)
  const next = String(formData.get("next") ?? "");
  redirect(next.startsWith("/dashboard") && !next.startsWith("//") ? next : "/dashboard");
}
