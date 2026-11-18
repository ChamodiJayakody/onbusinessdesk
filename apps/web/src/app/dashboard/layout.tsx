import Link from "next/link";
import { AccountMenu } from "@/components/account-menu";
import { sidebarSections } from "@/lib/navigation";
import { requireActiveOrg } from "@/server/session";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { actor, org, orgs, access } = await requireActiveOrg();
  const sections = sidebarSections(access);

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex print:hidden h-screen w-60 flex-col gap-4 border-r bg-muted/40 p-3">
        <p className="truncate px-2 pt-1 font-semibold">{org.name}</p>
        <nav className="grid gap-4 overflow-y-auto">
          {sections.map((section) => (
            <div key={section.title ?? "personal"} className="grid gap-1">
              {section.title && (
                <p className="px-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  {section.title}
                </p>
              )}
              {section.links.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="rounded-md px-2 py-1.5 text-sm hover:bg-accent"
                >
                  {link.label}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="mt-auto">
          <AccountMenu email={actor.email} current={org} businesses={orgs} />
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-8 print:p-0">{children}</main>
    </div>
  );
}
