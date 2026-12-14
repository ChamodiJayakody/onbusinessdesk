"use server";

import {
  addHoliday,
  addOnboardingStep,
  addTemplateStep,
  AppError,
  deleteHoliday,
  deleteOnboarding,
  deleteOnboardingStep,
  deleteTemplateStep,
  importSriLankaHolidays,
  moveTemplateStep,
  resetOnboardingTemplate,
  setHolidayDayOff,
  setOnboardingAuto,
  setOnboardingStepDone,
  startOnboarding,
  updateTemplateStep,
  updateStaffPrivate,
  updateStaffWork,
} from "@obd/application";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

/** People & HR actions: staff details, holidays and onboarding. */

function backOf(formData: FormData, fallback: string) {
  const back = String(formData.get("back") ?? "");
  return back.startsWith("/dashboard/") && !back.startsWith("//") ? back : fallback;
}

const withParam = (url: string, key: string, value: string) =>
  `${url}${url.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(value)}`;

async function run(
  formData: FormData,
  fallback: string,
  work: () => Promise<unknown>,
  message?: string,
) {
  const back = backOf(formData, fallback);
  try {
    await work();
  } catch (e) {
    if (e instanceof AppError) redirect(withParam(back, "error", e.message));
    throw e;
  }
  revalidatePath("/dashboard", "layout");
  // a form in its own tab goes back to the list once saved (`done`); problems stay on the form
  const after = String(formData.get("done") ?? "");
  const target = after.startsWith("/dashboard/") && !after.startsWith("//") ? after : back;
  redirect(message ? withParam(target, "message", message) : target);
}

const field = (formData: FormData, name: string) => formData.get(name);
const id = (formData: FormData, name = "id") => String(formData.get(name) ?? "");

// ---------- staff ----------

export async function updateStaffWorkAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const userId = id(formData, "userId");
  await run(
    formData,
    `/dashboard/people/${userId}`,
    () =>
      updateStaffWork(getDb(), actor, org.id, userId, {
        jobTitle: field(formData, "jobTitle"),
        departmentId: field(formData, "departmentId"),
        managerUserId: field(formData, "managerUserId"),
        employmentType: field(formData, "employmentType"),
        startDate: field(formData, "startDate"),
        workPhone: field(formData, "workPhone"),
      }),
    "Work details saved",
  );
}

export async function updateStaffPrivateAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const userId = id(formData, "userId");
  const input: Record<string, FormDataEntryValue | null> = {
    personalPhone: field(formData, "personalPhone"),
    personalEmail: field(formData, "personalEmail"),
    homeAddress: field(formData, "homeAddress"),
    emergencyName: field(formData, "emergencyName"),
    emergencyRelation: field(formData, "emergencyRelation"),
    emergencyPhone: field(formData, "emergencyPhone"),
  };
  if (formData.has("hrNotes")) input.hrNotes = field(formData, "hrNotes");
  await run(
    formData,
    `/dashboard/people/${userId}`,
    () => updateStaffPrivate(getDb(), actor, org.id, userId, input),
    "Private details saved",
  );
}

// ---------- holidays ----------

export async function importHolidaysAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const year = String(formData.get("year") ?? "");
  await run(
    formData,
    `/dashboard/holidays?year=${year}`,
    () => importSriLankaHolidays(getDb(), actor, org.id, { year, set: field(formData, "set") }),
    `Sri Lanka's ${year} holidays added`,
  );
}

export async function addHolidayAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(
    formData,
    "/dashboard/holidays",
    () =>
      addHoliday(getDb(), actor, org.id, {
        date: field(formData, "date"),
        name: field(formData, "name"),
        kind: field(formData, "kind"),
        dayOff: field(formData, "dayOff"),
      }),
    "Holiday added",
  );
}

export async function setHolidayDayOffAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(formData, "/dashboard/holidays", () =>
    setHolidayDayOff(getDb(), actor, org.id, id(formData), formData.get("dayOff") === "1"),
  );
}

export async function deleteHolidayAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(
    formData,
    "/dashboard/holidays",
    () => deleteHoliday(getDb(), actor, org.id, id(formData)),
    "Holiday removed",
  );
}

// ---------- onboarding ----------

export async function startOnboardingAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(
    formData,
    "/dashboard/onboarding",
    () => startOnboarding(getDb(), actor, org.id, id(formData, "userId")),
    "Checklist started",
  );
}

export async function addOnboardingStepAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(formData, "/dashboard/onboarding", () =>
    addOnboardingStep(getDb(), actor, org.id, id(formData, "checklistId"), {
      label: field(formData, "label"),
      owner: field(formData, "owner"),
    }),
  );
}

export async function setOnboardingStepDoneAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(formData, "/dashboard/onboarding", () =>
    setOnboardingStepDone(getDb(), actor, org.id, id(formData), formData.get("done") === "1"),
  );
}

export async function deleteOnboardingStepAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(formData, "/dashboard/onboarding", () =>
    deleteOnboardingStep(getDb(), actor, org.id, id(formData)),
  );
}

export async function deleteOnboardingAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(
    formData,
    "/dashboard/onboarding",
    () => deleteOnboarding(getDb(), actor, org.id, id(formData)),
    "Checklist removed",
  );
}

// ---------- the onboarding template ----------

const TEMPLATE = "/dashboard/onboarding?tab=template";

export async function addTemplateStepAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(formData, TEMPLATE, () =>
    addTemplateStep(getDb(), actor, org.id, {
      label: field(formData, "label"),
      owner: field(formData, "owner"),
    }),
  );
}

export async function updateTemplateStepAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(formData, TEMPLATE, () =>
    updateTemplateStep(getDb(), actor, org.id, id(formData, "key"), {
      label: field(formData, "label"),
      owner: field(formData, "owner"),
    }),
  );
}

export async function deleteTemplateStepAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(formData, TEMPLATE, () =>
    deleteTemplateStep(getDb(), actor, org.id, id(formData, "key")),
  );
}

export async function moveTemplateStepAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(formData, TEMPLATE, () =>
    moveTemplateStep(
      getDb(),
      actor,
      org.id,
      id(formData, "key"),
      field(formData, "direction") === "up" ? "up" : "down",
    ),
  );
}

export async function resetOnboardingTemplateAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(
    formData,
    TEMPLATE,
    () => resetOnboardingTemplate(getDb(), actor, org.id),
    "Back to the usual steps",
  );
}

export async function setOnboardingAutoAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const on = field(formData, "auto") === "1";
  await run(
    formData,
    TEMPLATE,
    () => setOnboardingAuto(getDb(), actor, org.id, on),
    on ? "New people will get a checklist when they join" : "Checklists won't start by themselves",
  );
}
