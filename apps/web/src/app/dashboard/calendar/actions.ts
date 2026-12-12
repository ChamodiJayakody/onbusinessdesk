"use server";

import { AppError, createEvent, deleteEvent, updateEvent } from "@obd/application";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

const readEvent = (f: FormData) => ({
  title: f.get("title"),
  description: f.get("description"),
  location: f.get("location"),
  allDay: f.get("allDay"),
  startDate: f.get("startDate"),
  startTime: f.get("startTime"),
  endDate: f.get("endDate"),
  endTime: f.get("endTime"),
  visibility: f.get("visibility"),
  projectId: f.get("projectId"),
  contactId: f.get("contactId"),
  attendeeIds: f.getAll("attendeeIds"),
});
const fail = (url: string, e: unknown): never => {
  if (e instanceof AppError)
    redirect(`${url}${url.includes("?") ? "&" : "?"}error=${encodeURIComponent(e.message)}`);
  throw e;
};

export async function createEventAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  try {
    await createEvent(getDb(), actor, org.id, readEvent(formData));
  } catch (e) {
    // the form is a pop-up over the calendar: errors reopen it, success shows the month
    const day = String(formData.get("startDate") ?? "");
    const ok = /^\d{4}-\d{2}-\d{2}$/.test(day);
    fail(ok ? `/dashboard/calendar?month=${day.slice(0, 7)}&new=${day}` : "/dashboard/calendar", e);
  }
  revalidatePath("/dashboard", "layout");
  const day = String(formData.get("startDate") ?? "");
  const month = /^\d{4}-\d{2}-\d{2}$/.test(day) ? `month=${day.slice(0, 7)}&` : "";
  redirect(`/dashboard/calendar?${month}message=Event added`);
}

export async function updateEventAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  try {
    await updateEvent(getDb(), actor, org.id, id, readEvent(formData));
  } catch (e) {
    fail(`/dashboard/calendar/events/${id}?edit=1`, e);
  }
  revalidatePath("/dashboard", "layout");
  redirect(`/dashboard/calendar/events/${id}?message=Saved`);
}

export async function deleteEventAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  try {
    await deleteEvent(getDb(), actor, org.id, id);
  } catch (e) {
    fail(`/dashboard/calendar/events/${id}`, e);
  }
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard/calendar?message=Event deleted");
}
