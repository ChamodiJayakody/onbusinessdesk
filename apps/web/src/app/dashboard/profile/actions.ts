"use server";

import { setMyAvatar, updateMyProfile } from "@obd/application";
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
  await submit(() => setMyAvatar(getDb(), actor, value || null), {
    ok: "/dashboard/profile?saved=1",
    error: "/dashboard/profile",
  });
}
