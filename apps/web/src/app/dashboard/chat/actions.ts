"use server";

import { AppError, deleteChatMessage, editChatMessage, postChatMessage } from "@obd/application";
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
