"use server";

import {
  AppError,
  cancelLeave,
  decideLeave,
  requestLeave,
  updateLeaveSettings,
} from "@obd/application";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

const LEAVE = "/dashboard/leave";

/** Runs the change; on a problem, goes back to the form it came from (`onError`) with the message. */
async function run(
  work: () => Promise<unknown>,
  message: string,
  onError = LEAVE,
  onDone = LEAVE,
): Promise<never> {
  try {
    await work();
  } catch (e) {
    if (e instanceof AppError)
      redirect(
        `${onError}${onError.includes("?") ? "&" : "?"}error=${encodeURIComponent(e.message)}`,
      );
    throw e;
  }
  revalidatePath("/dashboard", "layout");
  redirect(`${onDone}${onDone.includes("?") ? "&" : "?"}message=${encodeURIComponent(message)}`);
}

export async function requestLeaveAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(
    () =>
      requestLeave(getDb(), actor, org.id, {
        type: formData.get("type"),
        startDate: formData.get("startDate"),
        endDate: formData.get("endDate"),
        halfDay: formData.get("halfDay"),
        reason: formData.get("reason"),
      }),
    "Leave requested. It will show as approved once your manager says yes.",
    `${LEAVE}?tab=ask`,
  );
}

export async function cancelLeaveAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(
    () => cancelLeave(getDb(), actor, org.id, String(formData.get("id") ?? "")),
    "Leave cancelled",
  );
}

export async function decideLeaveAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const decision = String(formData.get("decision") ?? "");
  await run(
    () =>
      decideLeave(getDb(), actor, org.id, String(formData.get("id") ?? ""), {
        decision,
        note: formData.get("note"),
      }),
    decision === "approve" ? "Leave approved" : "Leave declined",
  );
}

export async function leaveSettingsAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(
    () =>
      updateLeaveSettings(getDb(), actor, org.id, {
        annual: formData.get("annual"),
        casual: formData.get("casual"),
        sick: formData.get("sick"),
        workWeek: formData.get("workWeek"),
      }),
    "Leave settings saved",
    `${LEAVE}?tab=settings&edit=1`,
    `${LEAVE}?tab=settings`,
  );
}
