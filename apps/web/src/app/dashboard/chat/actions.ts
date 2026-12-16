"use server";

import {
  AppError,
  createChatGroup,
  deleteChatGroup,
  deleteChatMessage,
  editChatMessage,
  leaveChatGroup,
  postChatMessage,
  updateChatGroup,
} from "@obd/application";
import { revalidatePath } from "next/cache";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

/** Chat changes answer with a result instead of a new page, so the conversation stays put. */
type Result = { ok: true } | { ok: false; error: string };

async function run(work: () => Promise<unknown>): Promise<Result> {
  try {
    await work();
    return { ok: true };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.message };
    throw e;
  }
}

export async function sendMessageAction(conversationId: string, body: string): Promise<Result> {
  const { actor, org } = await requireActiveOrg();
  return run(() => postChatMessage(getDb(), actor, org.id, conversationId, body));
}

export async function editMessageAction(id: string, body: string): Promise<Result> {
  const { actor, org } = await requireActiveOrg();
  return run(() => editChatMessage(getDb(), actor, org.id, id, body));
}

export async function deleteMessageAction(id: string): Promise<Result> {
  const { actor, org } = await requireActiveOrg();
  return run(() => deleteChatMessage(getDb(), actor, org.id, id));
}

export async function createGroupAction(
  title: string,
  memberIds: string[],
): Promise<Result & { key?: string }> {
  const { actor, org } = await requireActiveOrg();
  try {
    const { key } = await createChatGroup(getDb(), actor, org.id, { title, memberIds });
    return { ok: true, key };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.message };
    throw e;
  }
}

export async function updateGroupAction(
  groupId: string,
  change: { title?: string; add?: string[]; remove?: string[] },
): Promise<Result> {
  const { actor, org } = await requireActiveOrg();
  const r = await run(() => updateChatGroup(getDb(), actor, org.id, groupId, change));
  revalidatePath("/dashboard/chat", "layout");
  return r;
}

export async function leaveGroupAction(groupId: string): Promise<Result> {
  const { actor, org } = await requireActiveOrg();
  const r = await run(() => leaveChatGroup(getDb(), actor, org.id, groupId));
  revalidatePath("/dashboard/chat", "layout");
  return r;
}

export async function deleteGroupAction(groupId: string): Promise<Result> {
  const { actor, org } = await requireActiveOrg();
  const r = await run(() => deleteChatGroup(getDb(), actor, org.id, groupId));
  revalidatePath("/dashboard/chat", "layout");
  return r;
}
