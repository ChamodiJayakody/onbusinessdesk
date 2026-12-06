"use server";

import {
  AppError,
  billProjectTime,
  deleteTimeEntry,
  logTime,
  setProjectBillingMethod,
  setProjectRates,
  startTimer,
  stopTimer,
  updateTimeEntry,
} from "@obd/application";
import { formatEstimate } from "@obd/domain";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

/** Where to go back to: a page inside the dashboard (never an outside address). */
function backTo(formData: FormData, fallback = "/dashboard/time") {
  const v = String(formData.get("back") ?? "");
  return v.startsWith("/dashboard") && !v.startsWith("//") ? v : fallback;
}
const withParam = (url: string, key: string, value: string) =>
  `${url}${url.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(value)}`;

/** Runs a change; an AppError goes back to the page as ?error=, anything else is thrown. */
async function run(back: string, work: () => Promise<string | void>) {
  let message: string | void;
  try {
    message = await work();
  } catch (e) {
    if (e instanceof AppError)
      redirect(withParam(back.replace(/[?&](error|message)=[^&]*/g, ""), "error", e.message));
    throw e;
  }
  revalidatePath("/dashboard", "layout");
  const clean = back.replace(/[?&](error|message)=[^&]*/g, "");
  redirect(message ? withParam(clean, "message", message) : clean);
}

export async function startTimerAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(backTo(formData), async () => {
    await startTimer(getDb(), actor, org.id, String(formData.get("taskId") ?? ""));
  });
}

export async function stopTimerAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(backTo(formData), async () => {
    const r = await stopTimer(getDb(), actor, org.id);
    return r ? `Timer stopped: ${formatEstimate(r.minutes)} logged` : undefined;
  });
}

const entryFields = (f: FormData) => ({
  date: f.get("date"),
  duration: f.get("duration"),
  note: f.get("note"),
  billable: f.get("billable"),
});

export async function logTimeAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(backTo(formData), async () => {
    await logTime(getDb(), actor, org.id, {
      taskId: formData.get("taskId"),
      ...entryFields(formData),
    });
    return "Time logged";
  });
}

export async function updateTimeEntryAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(backTo(formData), async () => {
    await updateTimeEntry(
      getDb(),
      actor,
      org.id,
      String(formData.get("id") ?? ""),
      entryFields(formData),
    );
    return "Saved";
  });
}

export async function deleteTimeEntryAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(backTo(formData), async () => {
    await deleteTimeEntry(getDb(), actor, org.id, String(formData.get("id") ?? ""));
    return "Time entry deleted";
  });
}

export async function setRatesAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const projectId = String(formData.get("projectId") ?? "");
  const people: Record<string, string> = {};
  for (const [k, v] of formData.entries())
    if (k.startsWith("rate:")) people[k.slice(5)] = String(v);
  await run(backTo(formData), async () => {
    await setProjectRates(getDb(), actor, org.id, projectId, {
      rate: formData.get("rate"),
      people,
    });
    return "Rates saved";
  });
}

export async function billTimeAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const projectId = String(formData.get("projectId") ?? "");
  let invoiceId = "";
  try {
    ({ invoiceId } = await billProjectTime(getDb(), actor, org.id, projectId, {
      dueDate: formData.get("dueDate"),
      template: formData.get("template"),
      taxRate: formData.get("taxRate"),
    }));
  } catch (e) {
    if (e instanceof AppError)
      redirect(withParam(`/dashboard/projects/${projectId}?tab=time`, "error", e.message));
    throw e;
  }
  revalidatePath("/dashboard", "layout");
  redirect(`/dashboard/finance/invoices/${invoiceId}`);
}

export async function setBillingMethodAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const projectId = String(formData.get("projectId") ?? "");
  await run(backTo(formData), async () => {
    await setProjectBillingMethod(getDb(), actor, org.id, projectId, formData.get("billingMethod"));
    return "Saved";
  });
}
