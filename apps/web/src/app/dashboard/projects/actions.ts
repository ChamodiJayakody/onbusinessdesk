"use server";

import {
  addProjectMember,
  createProject,
  deleteProject,
  removeProjectMember,
  setProjectArchived,
  updateProject,
  updateProjectRow,
} from "@obd/application";
import { submit } from "@/server/action";
import { getDb } from "@/server/db";
import { getFileStore } from "@/server/file-store";
import { requireActiveOrg } from "@/server/session";

const fields = (f: FormData) => ({
  name: f.get("name"),
  description: f.get("description"),
  clientId: f.get("clientId"),
  startDate: f.get("startDate"),
  dueDate: f.get("dueDate"),
  color: f.get("color"),
});
const page = (id: string, tab?: string) =>
  `/dashboard/projects/${encodeURIComponent(id)}${tab ? `?tab=${tab}` : ""}`;

export async function createProjectAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await submit(
    async () => page((await createProject(getDb(), actor, org.id, fields(formData))).id),
    {
      ok: "/dashboard/projects",
      error: "/dashboard/projects?tab=new",
    },
  );
}

export async function updateProjectAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  await submit(
    () =>
      updateProject(getDb(), actor, org.id, id, {
        ...fields(formData),
        status: formData.get("status"),
      }),
    { ok: `${page(id, "settings")}&saved=1`, error: page(id, "settings") },
  );
}

export async function archiveProjectAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  await submit(
    () => setProjectArchived(getDb(), actor, org.id, id, formData.get("archived") === "true"),
    { ok: page(id, "settings"), error: page(id, "settings") },
  );
}

export async function deleteProjectAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  await submit(
    () => deleteProject(getDb(), getFileStore(), actor, org.id, id, formData.get("confirmName")),
    { ok: "/dashboard/projects?deleted=1", error: page(id, "settings") },
  );
}

export async function addProjectMemberAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  await submit(
    () => addProjectMember(getDb(), actor, org.id, id, String(formData.get("userId") ?? "")),
    { ok: page(id, "people"), error: page(id, "people") },
  );
}

export async function removeProjectMemberAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  await submit(
    () => removeProjectMember(getDb(), actor, org.id, id, String(formData.get("userId") ?? "")),
    { ok: page(id, "people"), error: page(id, "people") },
  );
}

/** A change made in a row of the projects table; only the fields sent are changed. */
export async function updateProjectRowAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  const raw = String(formData.get("back") ?? "");
  const back = raw.startsWith("/dashboard/projects") ? raw : "/dashboard/projects";
  const patch: Record<string, FormDataEntryValue> = {};
  for (const k of ["name", "status", "startDate", "dueDate"])
    if (formData.has(k)) patch[k] = formData.get(k)!;
  await submit(() => updateProjectRow(getDb(), actor, org.id, id, patch), {
    ok: back,
    error: back,
  });
}
