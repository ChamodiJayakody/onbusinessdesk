import { cookies } from "next/headers";
import { AppShell, SIDEBAR_COOKIE } from "@/components/app-shell";
import { sidebarSections } from "@/lib/navigation";
import { requireActiveOrg } from "@/server/session";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { actor, org, orgs, access } = await requireActiveOrg();
  const collapsed = (await cookies()).get(SIDEBAR_COOKIE)?.value === "collapsed";
  return (
    <AppShell
      sections={sidebarSections(access)}
      email={actor.email}
      current={org}
      businesses={orgs}
      canOpenSettings={Boolean(access.permissions["org.settings.read"])}
      initialCollapsed={collapsed}
    >
      {children}
    </AppShell>
  );
}
