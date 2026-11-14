"use server";

import {
  AppError,
  changeMemberRole,
  inviteMember,
  revokeInvitation,
  setMemberStatus,
  setPermissionGrant,
} from "@obd/application";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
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

/** Runs a team change, then reloads the Team page (with the error message if it was refused). */
async function teamChange(run: () => Promise<void>) {
  let error = "";
  try {
    await run();
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    error = e.message;
  }
  revalidatePath("/dashboard", "layout");
  redirect(error ? `/dashboard/members?error=${encodeURIComponent(error)}` : "/dashboard/members");
}

export async function changeRoleAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await teamChange(() =>
    changeMemberRole(getDb(), actor, org.id, String(formData.get("userId") ?? ""), {
      roleKey: formData.get("roleKey"),
    }),
  );
}

export async function setStatusAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await teamChange(() =>
    setMemberStatus(
      getDb(),
      actor,
      org.id,
      String(formData.get("userId") ?? ""),
      formData.get("status"),
    ),
  );
}

export async function setGrantAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await teamChange(() =>
    setPermissionGrant(
      getDb(),
      actor,
      org.id,
      String(formData.get("userId") ?? ""),
      String(formData.get("permissionKey") ?? ""),
      formData.get("granted") === "true",
    ),
  );
}
