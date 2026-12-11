"use server";

import { AppError, createFollowUp, deleteFollowUp, setFollowUpDone } from "@obd/application";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

/** Where to go back to: a page of the app, else the Follow-ups page. */
function backOf(formData: FormData) {
  const back = String(formData.get("back") ?? "");
  return back.startsWith("/dashboard/") && !back.startsWith("//") ? back : "/dashboard/follow-ups";
}

const withParam = (url: string, key: string, value: string) =>
  `${url}${url.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(value)}`;

async function run(formData: FormData, work: () => Promise<unknown>, message?: string) {
  const back = backOf(formData);
  try {
    await work();
  } catch (e) {
    if (e instanceof AppError) redirect(withParam(back, "error", e.message));
    throw e;
  }
  revalidatePath("/dashboard", "layout");
  // a form in its own tab goes to the list once saved (`done`); problems stay on the form
  const after = String(formData.get("done") ?? "");
  const target = after.startsWith("/dashboard/") && !after.startsWith("//") ? after : back;
  redirect(message ? withParam(target, "message", message) : target);
}

export async function createFollowUpAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(
    formData,
    () =>
      createFollowUp(getDb(), actor, org.id, {
        title: formData.get("title"),
        kind: formData.get("kind"),
        dueDate: formData.get("dueDate"),
        dueTime: formData.get("dueTime"),
        dealId: formData.get("dealId"),
        contactId: formData.get("contactId"),
        assigneeId: formData.get("assigneeId"),
        notes: formData.get("notes"),
      }),
    "Follow-up added",
  );
}

export async function setFollowUpDoneAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(formData, () =>
    setFollowUpDone(
      getDb(),
      actor,
      org.id,
      String(formData.get("id") ?? ""),
      formData.get("done") === "1",
    ),
  );
}

export async function deleteFollowUpAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(
    formData,
    () => deleteFollowUp(getDb(), actor, org.id, String(formData.get("id") ?? "")),
    "Follow-up removed",
  );
}
