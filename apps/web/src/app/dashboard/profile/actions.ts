"use server";

import { revalidatePath } from "next/cache";

import {
  AppError,
  checkNewEmail,
  setMyDailyEmail,
  setMyAvatar,
  updateMyBirthday,
  updateMyProfile,
} from "@obd/application";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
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

export async function setAvatarAction(formData: FormData) {
  const { actor } = await requireActiveOrg();
  const value = String(formData.get("avatarPng") ?? "");
  // a new picture: redraw the app frame too, so it changes everywhere at once
  revalidatePath("/dashboard", "layout");
  await submit(() => setMyAvatar(getDb(), actor, value || null), {
    ok: "/dashboard/profile?saved=1",
    error: "/dashboard/profile",
  });
}

export async function updateBirthdayAction(formData: FormData) {
  const { actor } = await requireActiveOrg();
  const m = String(formData.get("birthMonth") ?? "");
  const d = String(formData.get("birthDay") ?? "");
  await submit(
    () =>
      updateMyBirthday(getDb(), actor, {
        birthday: m && d ? `${m}-${d}` : "",
        showBirthday: formData.get("showBirthday"),
      }),
    { ok: "/dashboard/profile?saved=1", error: "/dashboard/profile" },
  );
}

/**
 * Starts a sign-in email change. Supabase emails a confirmation link (to the new address, and to
 * the current one too when "secure email change" is on); the change happens when it is opened.
 */
export async function changeEmailAction(formData: FormData) {
  const { actor } = await requireActiveOrg();
  let email: string;
  try {
    email = checkNewEmail(actor.email, { email: formData.get("email") });
  } catch (e) {
    if (e instanceof AppError)
      redirect(`/dashboard/profile?emailError=${encodeURIComponent(e.message)}#email`);
    throw e;
  }
  const h = await headers();
  const origin = h.get("origin") ?? `https://${h.get("host")}`;
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser(
    { email },
    {
      emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent("/dashboard/profile?email=changed")}`,
    },
  );
  if (error) {
    const msg = /already|registered|exists/i.test(error.message)
      ? "Another account already uses that email."
      : /rate|too many/i.test(error.message)
        ? "Too many tries. Wait a few minutes, then try again."
        : "The email couldn't be changed. Try again later.";
    redirect(`/dashboard/profile?emailError=${encodeURIComponent(msg)}#email`);
  }
  redirect(`/dashboard/profile?email=sent&to=${encodeURIComponent(email)}#email`);
}

/** The morning email on or off. */
export async function setDailyEmailAction(formData: FormData) {
  const { actor } = await requireActiveOrg();
  await setMyDailyEmail(getDb(), actor, formData.get("on") === "1");
  redirect("/dashboard/profile?saved=1#morning-email");
}
