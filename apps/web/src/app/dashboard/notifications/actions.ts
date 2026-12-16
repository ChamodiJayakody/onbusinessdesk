"use server";

import { listMyNotifications, markNotificationsRead, type NotificationRow } from "@obd/application";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

/** The bell's list: my latest notifications in this business, and how many are unread. */
export async function myNotificationsAction(): Promise<{
  items: NotificationRow[];
  unread: number;
}> {
  const { actor, org } = await requireActiveOrg();
  return listMyNotifications(getDb(), actor, org.id, 30);
}

/** Marks notifications read: some (by id) or all. Returns the new unread count. */
export async function markReadAction(ids: string[] | "all"): Promise<number> {
  const { actor, org } = await requireActiveOrg();
  await markNotificationsRead(getDb(), actor, org.id, ids);
  return (await listMyNotifications(getDb(), actor, org.id, 1)).unread;
}
