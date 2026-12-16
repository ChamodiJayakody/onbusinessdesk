import "server-only";
import { dailyChecksAfterResponse, sendWebhooksAfterResponse } from "./webhooks";
import {
  loadWorkspace,
  type Access,
  type Actor,
  type RunningTimer,
  type WorkspaceOrg,
} from "@obd/application";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { getDb } from "./db";

export const ACTIVE_ORG_COOKIE = "obd_org_id";

/**
 * The logged-in person, verified by Supabase. Redirects to /login if not logged in.
 * `cache` makes it run once per request, however many layouts and pages ask for it.
 */
export const requireActor = cache(async (): Promise<Actor> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub || typeof claims.email !== "string") redirect("/login");
  const meta = claims.user_metadata as { full_name?: unknown } | undefined;
  const name = typeof meta?.full_name === "string" ? meta.full_name.trim() : "";
  return { userId: claims.sub, email: claims.email, name: name || null };
});

/** My name and businesses, read once per request (one database transaction). */
const workspace = cache(async () => {
  const actor = await requireActor();
  const wanted = (await cookies()).get(ACTIVE_ORG_COOKIE)?.value ?? null;
  return { actor, ...(await loadWorkspace(getDb(), actor, wanted)) };
});

/**
 * The business the person is working in. The cookie only *suggests* an org;
 * membership is always re-checked in the database before it is used.
 */
export async function requireActiveOrg(): Promise<{
  actor: Actor;
  org: WorkspaceOrg;
  orgs: WorkspaceOrg[];
  access: Access;
  myName: string | null;
  myAvatarVersion: string | null;
  runningTimer: RunningTimer | null;
  unreadChat: number;
  unreadNotifications: number;
  teamPhotos: Record<string, string>;
}> {
  const w = await workspace();
  const { actor, org, orgs, access, myName, myAvatarVersion, runningTimer, unreadChat } = w;
  if (!org || !access) redirect("/choose");
  sendWebhooksAfterResponse(org.id);
  dailyChecksAfterResponse(org.id);
  return {
    actor,
    org,
    orgs,
    access,
    myName,
    myAvatarVersion,
    runningTimer,
    unreadChat,
    unreadNotifications: w.unreadNotifications,
    teamPhotos: w.teamPhotos,
  };
}

/** For pages outside a business (the picker, setup): my name and businesses, without choosing one. */
export async function loadMyWorkspace() {
  const { actor, orgs, myName, myAvatarVersion } = await workspace();
  return { actor, orgs, myName, myAvatarVersion };
}
