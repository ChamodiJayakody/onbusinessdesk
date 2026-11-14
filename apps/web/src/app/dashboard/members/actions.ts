"use server";

import { AppError, inviteMember, revokeInvitation } from "@obd/application";
import { revalidatePath } from "next/cache";
import { siteUrl } from "@/lib/env";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

export type InviteState = { link?: string; email?: string; error?: string };

export async function inviteMemberAction(
  _prev: InviteState,
  formData: FormData,
): Promise<InviteState> {
  const { actor, org } = await requireActiveOrg();
  try {
    const email = String(formData.get("email") ?? "");
    const { token } = await inviteMember(getDb(), actor, org.id, {
      email,
      roleKey: formData.get("roleKey"),
    });
    revalidatePath("/dashboard/members");
    // Email sending comes later (Resend). For now the inviter copies this link and sends it.
    return { link: `${siteUrl()}/invite?token=${encodeURIComponent(token)}`, email };
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
}

export async function revokeInvitationAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  try {
    await revokeInvitation(getDb(), actor, org.id, String(formData.get("invitationId") ?? ""));
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
  }
  revalidatePath("/dashboard/members");
}
