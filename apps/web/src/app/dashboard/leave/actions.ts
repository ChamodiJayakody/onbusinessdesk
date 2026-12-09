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

async function run(work: () => Promise<unknown>, message: string): Promise<never> {
  try {
    await work();
  } catch (e) {
    if (e instanceof AppError) redirect(`${LEAVE}?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  revalidatePath("/dashboard", "layout");
  redirect(`${LEAVE}?message=${encodeURIComponent(message)}`);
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
    "Leave requested. It will show as approved once an Owner or Admin says yes.",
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
  );
}
