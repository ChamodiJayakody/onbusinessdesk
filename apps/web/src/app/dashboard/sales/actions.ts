"use server";

import {
  AppError,
  createDeal,
  deleteDeal,
  makeClientFromDeal,
  makeProjectFromDeal,
  makeQuoteFromDeal,
  moveDeal,
  updateDeal,
} from "@obd/application";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

const SALES = "/dashboard/sales";
const withParam = (url: string, key: string, value: string) =>
  `${url}${url.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(value)}`;

const readDeal = (f: FormData) => ({
  title: f.get("title"),
  contactId: f.get("who") === "lead" ? "" : f.get("contactId"),
  leadName: f.get("leadName"),
  leadEmail: f.get("leadEmail"),
  leadPhone: f.get("leadPhone"),
  value: f.get("value"),
  stage: f.get("stage") || undefined,
  ownerId: f.get("ownerId"),
  source: f.get("source"),
  expectedCloseDate: f.get("expectedCloseDate"),
  followUpDate: f.get("followUpDate"),
  nextStep: f.get("nextStep"),
  notes: f.get("notes"),
  lostReason: f.get("lostReason"),
});

async function run(back: string, work: () => Promise<string | void>): Promise<never> {
  let target: string | void;
  try {
    target = await work();
  } catch (e) {
    if (e instanceof AppError) redirect(withParam(back, "error", e.message));
    throw e;
  }
  revalidatePath("/dashboard", "layout");
  redirect(target ?? back);
}

export async function createDealAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  // the form is a pop-up over the pipeline: errors reopen it, success shows the board
  const stage = String(formData.get("stage") ?? "");
  await run(`${SALES}?new=1${/^[a-z_]+$/.test(stage) ? `&stage=${stage}` : ""}`, async () => {
    await createDeal(getDb(), actor, org.id, readDeal(formData));
    return `${SALES}?message=Deal added`;
  });
}

export async function updateDealAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  await run(`${SALES}/${id}?edit=1`, async () => {
    await updateDeal(getDb(), actor, org.id, id, readDeal(formData));
    return `${SALES}/${id}?message=Saved`;
  });
}

/** Quick buttons on the deal page: Won, Lost (with a reason), back to open. */
export async function setStageAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  await run(`${SALES}/${id}`, async () => {
    await moveDeal(getDb(), actor, org.id, id, {
      stage: formData.get("stage"),
      lostReason: formData.get("lostReason"),
    });
  });
}

/** Dragging a card on the board. Answers instead of redirecting, so the board stays put. */
export async function moveDealAction(
  id: string,
  stage: string,
  afterId: string | null,
  beforeId: string | null,
  lostReason?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { actor, org } = await requireActiveOrg();
  try {
    await moveDeal(getDb(), actor, org.id, id, { stage, afterId, beforeId, lostReason });
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.message };
    throw e;
  }
  revalidatePath(SALES);
  return { ok: true };
}

export async function deleteDealAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  await run(`${SALES}/${id}`, async () => {
    await deleteDeal(getDb(), actor, org.id, id);
    return `${SALES}?message=Deal deleted`;
  });
}

export async function makeClientAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  await run(`${SALES}/${id}`, async () => {
    await makeClientFromDeal(getDb(), actor, org.id, id);
    return `${SALES}/${id}?message=Added to your clients`;
  });
}

export async function makeQuoteAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  await run(`${SALES}/${id}`, async () => {
    const { quoteId } = await makeQuoteFromDeal(getDb(), actor, org.id, id);
    return `/dashboard/finance/quotes/${quoteId}`;
  });
}

export async function makeProjectAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  await run(`${SALES}/${id}`, async () => {
    const { projectId } = await makeProjectFromDeal(getDb(), actor, org.id, id);
    return `/dashboard/projects/${projectId}`;
  });
}
