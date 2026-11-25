import { getMyName } from "@obd/application";
import { cookies } from "next/headers";
import { AppShell, SIDEBAR_COOKIE } from "@/components/app-shell";
import { sidebarSections } from "@/lib/navigation";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { actor, org, orgs, access } = await requireActiveOrg();
  const [cookieStore, myName] = await Promise.all([cookies(), getMyName(getDb(), actor)]);
  const collapsed = cookieStore.get(SIDEBAR_COOKIE)?.value === "collapsed";
  return (
    <AppShell
      sections={sidebarSections(access)}
      email={actor.email}
      myName={myName}
      current={org}
      businesses={orgs}
      canOpenSettings={Boolean(access.permissions["org.settings.read"])}
      initialCollapsed={collapsed}
    >
      {children}
    </AppShell>
  );
}
