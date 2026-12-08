"use server";

import { setMyAvatar, updateMyBirthday, updateMyProfile } from "@obd/application";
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
