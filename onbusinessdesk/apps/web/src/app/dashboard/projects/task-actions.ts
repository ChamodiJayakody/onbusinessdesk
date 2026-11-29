"use server";

import { createTask, deleteTask, setTaskStatus, updateTask } from "@obd/application";
import { submit } from "@/server/action";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

/** Where to go afterwards: back to My Work, or to the project the form was on. */
function back(f: FormData) {
  const path =
    f.get("from") === "my-work"
      ? "/dashboard/my-work"
      : `/dashboard/projects/${String(f.get("projectId") ?? "")}`;
  return { ok: path, error: path };
}
const fields = (f: FormData) => ({
  title: f.get("title"),
  description: f.get("description"),
  dueDate: f.get("dueDate"),
  assigneeId: f.get("assigneeId"),
});

export async function createTaskAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const projectId = String(formData.get("projectId") ?? "");
  await submit(
    async () => void (await createTask(getDb(), actor, org.id, projectId, fields(formData))),
    back(formData),
  );
}

export async function updateTaskAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await submit(
    () =>
      updateTask(getDb(), actor, org.id, String(formData.get("taskId") ?? ""), {
        ...fields(formData),
        status: formData.get("status"),
      }),
    back(formData),
  );
}

export async function setTaskStatusAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await submit(
    () =>
      setTaskStatus(
        getDb(),
        actor,
        org.id,
        String(formData.get("taskId") ?? ""),
        formData.get("status"),
      ),
    back(formData),
  );
}

export async function deleteTaskAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await submit(
    () => deleteTask(getDb(), actor, org.id, String(formData.get("taskId") ?? "")),
    back(formData),
  );
}
