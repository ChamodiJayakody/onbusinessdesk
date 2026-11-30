"use server";

import { AppError, deleteFile, uploadFile } from "@obd/application";
import { revalidatePath } from "next/cache";
import { getDb } from "@/server/db";
import { getFileStore } from "@/server/file-store";
import { requireActiveOrg } from "@/server/session";

export type UploadState = { error?: string; ok?: number };

/** The page to refresh afterwards. Only pages inside the app are accepted. */
const backPath = (f: FormData) => {
  const back = String(f.get("back") ?? "");
  return back.startsWith("/dashboard/") ? back : "/dashboard";
};

export async function uploadFileAction(
  _prev: UploadState,
  formData: FormData,
): Promise<UploadState> {
  const { actor, org } = await requireActiveOrg();
  const store = getFileStore();
  if (!store) return { error: "File uploads aren't set up yet." };
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a file first." };
  try {
    await uploadFile(getDb(), store, actor, org.id, {
      ownerType: formData.get("ownerType"),
      ownerId: formData.get("ownerId"),
      name: file.name,
      bytes: new Uint8Array(await file.arrayBuffer()),
    });
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  revalidatePath(backPath(formData));
  return { ok: Date.now() }; // a new value each time, so the form can clear itself
}

export async function deleteFileAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const store = getFileStore();
  if (!store) return;
  await deleteFile(getDb(), store, actor, org.id, String(formData.get("fileId") ?? ""));
  revalidatePath(backPath(formData));
}
