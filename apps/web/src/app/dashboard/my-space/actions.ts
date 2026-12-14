"use server";

import {
  addMyTodo,
  clearMyDoneTodos,
  deleteMyNote,
  deleteMyTodo,
  editMyTodo,
  pinMyNote,
  saveMyNote,
  toggleMyTodo,
} from "@obd/application";
import { submit } from "@/server/action";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

const TODO = "/dashboard/my-space";
const NOTES = "/dashboard/my-space?tab=notes";
const str = (f: FormData, k: string) => String(f.get(k) ?? "");

export async function addTodoAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await submit(
    async () => {
      await addMyTodo(getDb(), actor, org.id, {
        text: formData.get("text"),
        dueOn: formData.get("dueOn"),
      });
    },
    { ok: TODO, error: TODO },
  );
}

export async function editTodoAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = str(formData, "todoId");
  await submit(
    () =>
      editMyTodo(getDb(), actor, org.id, id, {
        text: formData.get("text"),
        dueOn: formData.get("dueOn"),
      }),
    { ok: TODO, error: `${TODO}?edit=${id}` },
  );
}

export async function toggleTodoAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await submit(() => toggleMyTodo(getDb(), actor, org.id, str(formData, "todoId")), {
    ok: TODO,
    error: TODO,
  });
}

export async function deleteTodoAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await submit(() => deleteMyTodo(getDb(), actor, org.id, str(formData, "todoId")), {
    ok: TODO,
    error: TODO,
  });
}

export async function clearDoneAction() {
  const { actor, org } = await requireActiveOrg();
  await submit(
    async () => {
      await clearMyDoneTodos(getDb(), actor, org.id);
    },
    { ok: TODO, error: TODO },
  );
}

export async function saveNoteAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = str(formData, "noteId");
  await submit(
    async () => {
      const saved = await saveMyNote(getDb(), actor, org.id, id || null, {
        title: formData.get("title"),
        body: formData.get("body"),
      });
      return `${NOTES}&note=${saved}`;
    },
    { ok: NOTES, error: `${NOTES}&note=${id || "new"}&edit=1` },
  );
}

export async function pinNoteAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = str(formData, "noteId");
  await submit(() => pinMyNote(getDb(), actor, org.id, id, str(formData, "pinned") === "true"), {
    ok: `${NOTES}&note=${id}`,
    error: NOTES,
  });
}

export async function deleteNoteAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await submit(() => deleteMyNote(getDb(), actor, org.id, str(formData, "noteId")), {
    ok: NOTES,
    error: NOTES,
  });
}
