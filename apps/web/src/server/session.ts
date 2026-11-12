import "server-only";
import {
  getMyAccess,
  getOrganizationForMember,
  listMyOrganizations,
  type Access,
  type Actor,
  type OrgSummary,
} from "@obd/application";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getDb } from "./db";

export const ACTIVE_ORG_COOKIE = "obd_org_id";

/** The logged-in person, verified by Supabase. Redirects to /login if not logged in. */
export async function requireActor(): Promise<Actor> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub || typeof claims.email !== "string") redirect("/login");
  return { userId: claims.sub, email: claims.email };
}

/**
 * The business the person is working in. The cookie only *suggests* an org;
 * membership is always re-checked in the database before it is used.
 */
export async function requireActiveOrg(): Promise<{
  actor: Actor;
  org: OrgSummary;
  orgs: OrgSummary[];
  access: Access;
}> {
  const actor = await requireActor();
  const db = getDb();
  const orgs = await listMyOrganizations(db, actor);
  if (orgs.length === 0) redirect("/onboarding");

  const wanted = (await cookies()).get(ACTIVE_ORG_COOKIE)?.value;
  const org = (wanted && (await getOrganizationForMember(db, actor, wanted))) || orgs[0]!;
  const access = await getMyAccess(db, actor, org.id);
  if (!access) redirect("/onboarding");
  return { actor, org, orgs, access };
}
