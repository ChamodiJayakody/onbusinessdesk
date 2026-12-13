"use server";

import {
  addTaskComment,
  createTask,
  createSubTask,
  deleteTask,
  setTaskStatus,
  updateTask,
} from "@obd/application";
import { submit } from "@/server/action";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

const fields = (f: FormData) => ({
  title: f.get("title"),
  description: f.get("description"),
  status: f.get("status"),
  priority: f.get("priority"),
  tag: f.get("tag"),
  progress: f.get("progress"),
  estimate: f.get("estimate"),
  dueDate: f.get("dueDate"),
  reporterId: f.get("reporterId"),
  assigneeIds: f.getAll("assigneeIds"),
});
const taskPage = (id: string) => `/dashboard/tasks/${id}`;

export async function createTaskAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const projectId = String(formData.get("projectId") ?? "");
  // the form is a pop-up; after saving, go back to the list it was opened from
  const from = String(formData.get("from") ?? "");
  const safeFrom = /^\/dashboard\/projects\/[0-9a-f-]{36}$/.test(from) ? from : "";
  await submit(
    async () => {
      await createTask(getDb(), actor, org.id, projectId, fields(formData));
      return safeFrom
        ? `${safeFrom}?tab=tasks&message=Task added`
        : "/dashboard/tasks?message=Task added";
    },
    {
      ok: "/dashboard/tasks",
      error: `/dashboard/tasks?tab=new&project=${encodeURIComponent(projectId)}${safeFrom ? `&from=${encodeURIComponent(safeFrom)}` : ""}`,
    },
  );
}

/** Quick-add a sub-task from its task's Sub-tasks tab (title, due date, one person, priority). */
export async function createSubTaskAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const parentId = String(formData.get("taskId") ?? "");
  const back = `${taskPage(parentId)}?tab=subtasks`;
  const assignee = String(formData.get("assigneeId") ?? "");
  await submit(
    async () => {
      await createSubTask(getDb(), actor, org.id, parentId, {
        title: formData.get("title"),
        dueDate: formData.get("dueDate"),
        priority: formData.get("priority") || undefined,
        assigneeIds: assignee ? [assignee] : [],
      });
      return `${back}&message=Sub-task added`;
    },
    { ok: back, error: back },
  );
}

export async function updateTaskAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("taskId") ?? "");
  await submit(() => updateTask(getDb(), actor, org.id, id, fields(formData)), {
    ok: `${taskPage(id)}?saved=1`,
    error: `${taskPage(id)}?edit=1`,
  });
}

/** Quick status buttons. `back` is where the button was (a list or the task page). */
export async function setTaskStatusAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("taskId") ?? "");
  const back = String(formData.get("back") ?? "") || taskPage(id);
  const safe = back.startsWith("/dashboard/") ? back : taskPage(id);
  await submit(() => setTaskStatus(getDb(), actor, org.id, id, formData.get("status")), {
    ok: safe,
    error: safe,
  });
}

export async function deleteTaskAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("taskId") ?? "");
  await submit(() => deleteTask(getDb(), actor, org.id, id), {
    ok: "/dashboard/tasks",
    error: taskPage(id),
  });
}

export async function addCommentAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("taskId") ?? "");
  await submit(
    async () => void (await addTaskComment(getDb(), actor, org.id, id, formData.get("body"))),
    { ok: `${taskPage(id)}#comments`, error: taskPage(id) },
  );
}
