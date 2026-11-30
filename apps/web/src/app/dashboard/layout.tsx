import { getMyName } from "@obd/application";
import { cookies } from "next/headers";
import { AppShell, SIDEBAR_COOKIE } from "@/components/app-shell";
import { sidebarSections } from "@/lib/navigation";
import { logoUrl } from "@/lib/logo-url";
import { themeStyle } from "@/lib/theme";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { actor, org, orgs, access } = await requireActiveOrg();
  const [cookieStore, myName] = await Promise.all([cookies(), getMyName(getDb(), actor)]);
  const collapsed = cookieStore.get(SIDEBAR_COOKIE)?.value === "collapsed";
  const toBusiness = (o: typeof org) => ({
    id: o.id,
    name: o.name,
    roleKey: o.roleKey,
    logoUrl: logoUrl(o.id, o.branding.logoPng),
  });
  return (
    <div style={themeStyle(org.branding)} className="contents">
      <AppShell
        sections={sidebarSections(access, org.branding.departments)}
        email={actor.email}
        myName={myName}
        current={toBusiness(org)}
        businesses={orgs.map(toBusiness)}
        canOpenSettings={Boolean(access.permissions["org.settings.read"])}
        initialCollapsed={collapsed}
      >
        {children}
      </AppShell>
    </div>
  );
}
