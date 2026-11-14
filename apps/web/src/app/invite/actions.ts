"use server";

import { acceptInvitation, AppError } from "@obd/application";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { ACTIVE_ORG_COOKIE, requireActor } from "@/server/session";

export async function acceptInvitationAction(formData: FormData) {
  const actor = await requireActor();
  const token = String(formData.get("token") ?? "");
  let orgId: string;
  try {
    orgId = (await acceptInvitation(getDb(), actor, token)).orgId;
  } catch (e) {
    if (e instanceof AppError) {
      redirect(`/invite?token=${encodeURIComponent(token)}&error=${encodeURIComponent(e.message)}`);
    }
    throw e;
  }
  (await cookies()).set(ACTIVE_ORG_COOKIE, orgId, { httpOnly: true, sameSite: "lax", path: "/" });
  redirect("/dashboard");
}
