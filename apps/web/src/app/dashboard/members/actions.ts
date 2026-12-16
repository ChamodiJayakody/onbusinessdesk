"use server";

import {
  AppError,
  changeMemberRole,
  generateInvitationCode,
  renewInvitationLink,
  inviteMember,
  revokeInvitation,
  setMemberPhoto,
  setMemberStatus,
  setPermissionGrant,
} from "@obd/application";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { inviteLink } from "@/lib/invite-link";
import { submit } from "@/server/action";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { emailConfigured } from "@/server/email";
import { emailInvitation } from "@/server/invite-email";

export type InviteState = {
  link?: string;
  email?: string;
  invitationId?: string;
  /** The link and code went to them by email. */
  emailed?: boolean;
  /** Email is set up but this one didn't go: send them by hand. */
  emailFailed?: boolean;
  error?: string;
};

export type CodeState = { code?: string; error?: string };

export async function inviteMemberAction(
  _prev: InviteState,
  formData: FormData,
): Promise<InviteState> {
  const { actor, org } = await requireActiveOrg();
  try {
    const email = String(formData.get("email") ?? "");
    const { token, invitationId } = await inviteMember(getDb(), actor, org.id, {
      email,
      roleKey: formData.get("roleKey"),
    });
    // with email set up, the link and a fresh code go straight to them
    const emailed = emailConfigured() && (await emailInvitation(actor, org.id, invitationId));
    revalidatePath("/dashboard/members");
    return {
      link: inviteLink(token),
      email,
      invitationId,
      emailed,
      emailFailed: emailConfigured() && !emailed,
    };
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
}

/** The admin presses "Generate code": a new one-time code, shown once, replacing any earlier one. */
export async function generateCodeAction(invitationId: string): Promise<CodeState> {
  const { actor, org } = await requireActiveOrg();
  try {
    const { code } = await generateInvitationCode(getDb(), actor, org.id, String(invitationId));
    revalidatePath("/dashboard/members");
    return { code };
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
}

/** "Email it again": a new link and code, sent to the invited address (the old ones stop working). */
export async function resendInvitationAction(
  invitationId: string,
): Promise<{ ok?: boolean; error?: string }> {
  const { actor, org } = await requireActiveOrg();
  try {
    const ok = await emailInvitation(actor, org.id, String(invitationId), { newLink: true });
    revalidatePath("/dashboard/members");
    return ok ? { ok } : { error: "The email couldn't be sent. Copy the link and code instead." };
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
}

/** "New link" on a pending invitation: replaces the link (the old one stops working). */
export async function renewLinkAction(
  invitationId: string,
): Promise<{ link?: string; error?: string }> {
  const { actor, org } = await requireActiveOrg();
  try {
    const { token } = await renewInvitationLink(getDb(), actor, org.id, String(invitationId));
    revalidatePath("/dashboard/members");
    return { link: inviteLink(token) };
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

export async function setMemberPhotoAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const value = String(formData.get("photoPng") ?? "");
  // a new picture: redraw the app frame too, so it changes everywhere at once
  revalidatePath("/dashboard", "layout");
  await submit(
    () =>
      setMemberPhoto(getDb(), actor, org.id, String(formData.get("userId") ?? ""), value || null),
    { ok: "/dashboard/members", error: "/dashboard/members" },
  );
}
