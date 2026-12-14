import { displayName } from "@obd/domain";
import { teamPhotoVersions, type WorkspaceOrg } from "@obd/application";
import { cookies } from "next/headers";
import { DepartmentNamesProvider } from "@/components/department-names";
import { AppShell } from "@/components/app-shell";
import { TeamPhotosProvider } from "@/components/profile/avatar";
import { SIDEBAR_COOKIE, SIDEBAR_STYLE_COOKIE, THEME_COOKIE } from "@/lib/shell-cookies";
import { NAV_COOKIE, parseNavPrefs } from "@/lib/nav-prefs";
import { sidebarSections } from "@/lib/navigation";
import { avatarUrl } from "@/lib/avatar-url";
import { logoUrl } from "@/lib/logo-url";
import { themeStyle } from "@/lib/theme";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { actor, org, orgs, access, myName, myAvatarVersion, runningTimer, unreadChat } =
    await requireActiveOrg();
  const [cookieStore, photos] = await Promise.all([
    cookies(),
    teamPhotoVersions(getDb(), actor, org.id),
  ]);
  // my own photo, or else the one this business added for me
  const myPhoto =
    avatarUrl(myAvatarVersion) ??
    (photos[actor.userId] ? `/api/avatar/${actor.userId}?v=${photos[actor.userId]}` : null);
  const collapsed = cookieStore.get(SIDEBAR_COOKIE)?.value === "collapsed";
  const sidebarStyle = cookieStore.get(SIDEBAR_STYLE_COOKIE)?.value === "dark" ? "dark" : "light";
  const theme = cookieStore.get(THEME_COOKIE)?.value === "dark" ? "dark" : "light";
  const navPrefs = parseNavPrefs(cookieStore.get(NAV_COOKIE)?.value);
  const toBusiness = (o: WorkspaceOrg) => ({
    id: o.id,
    name: o.name,
    roleKey: o.roleKey,
    roleName: o.roleName,
    logoUrl: logoUrl(o.id, o.logoVersion),
  });
  return (
    <div style={themeStyle(org)} className="contents">
      <AppShell
        sections={sidebarSections(access, org.departments, org.departmentNames, org.offering)}
        navPrefs={navPrefs}
        email={actor.email}
        myName={displayName(myName, actor.email)}
        avatar={myPhoto}
        showBilling={Boolean(access.permissions["billing.plan.read"])}
        current={toBusiness(org)}
        businesses={orgs.map(toBusiness)}
        canOpenSettings={Boolean(access.permissions["org.settings.read"])}
        initialCollapsed={collapsed}
        runningTimer={runningTimer}
        unreadChat={unreadChat}
        sidebarStyle={sidebarStyle}
        theme={theme}
      >
        <TeamPhotosProvider versions={photos}>
          <DepartmentNamesProvider names={org.departmentNames ?? {}}>
            {children}
          </DepartmentNamesProvider>
        </TeamPhotosProvider>
      </AppShell>
    </div>
  );
}
