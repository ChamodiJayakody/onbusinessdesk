"use server";

import { acceptInvitation, AppError } from "@obd/application";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { tokenFromInput } from "@/lib/invite-link";
import { getDb } from "@/server/db";
import { ACTIVE_ORG_COOKIE, requireActor } from "@/server/session";

export async function acceptInvitationAction(formData: FormData) {
  const actor = await requireActor();
  const token = String(formData.get("token") ?? "");
  let orgId: string;
  try {
    orgId = (await acceptInvitation(getDb(), actor, token, String(formData.get("code") ?? "")))
      .orgId;
  } catch (e) {
    if (e instanceof AppError) {
      redirect(`/invite?token=${encodeURIComponent(token)}&error=${encodeURIComponent(e.message)}`);
    }
    throw e;
  }
  (await cookies()).set(ACTIVE_ORG_COOKIE, orgId, { httpOnly: true, sameSite: "lax", path: "/" });
  redirect("/dashboard");
}

/** The pasted link (or just its token) becomes the normal invitation page. */
export async function openInvitationAction(formData: FormData) {
  await requireActor();
  const token = tokenFromInput(String(formData.get("link") ?? ""));
  redirect(`/invite?token=${encodeURIComponent(token)}`);
}
