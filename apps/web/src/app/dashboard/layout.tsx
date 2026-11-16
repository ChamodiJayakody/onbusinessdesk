import Link from "next/link";
import { Button } from "@/components/ui/button";
import { requireActiveOrg } from "@/server/session";
import { signOut } from "../login/actions";
import { switchOrganization } from "./actions";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { actor, org, orgs, access } = await requireActiveOrg();
  // Only show links the person can use. The pages and use cases check again.
  const nav = [
    { href: "/dashboard", label: "Home", show: true },
    {
      href: "/dashboard/my-work",
      label: "My work",
      show: Boolean(access.permissions["project.task.read"]),
    },
    {
      href: "/dashboard/projects",
      label: "Projects",
      show: Boolean(access.permissions["project.project.read"]),
    },
    {
      href: "/dashboard/clients",
      label: "Clients",
      show: Boolean(access.permissions["crm.contact.read"]),
    },
    { href: "/dashboard/members", label: "Team", show: true },
    { href: "/dashboard/settings", label: "Settings", show: true },
  ].filter((item) => item.show);
  return (
    <div className="flex min-h-screen">
      <aside className="flex w-60 flex-col gap-6 border-r bg-muted/40 p-4">
        <div>
          <p className="text-xs text-muted-foreground">Business</p>
          <p className="font-semibold">{org.name}</p>
          {orgs.length > 1 && (
            <form action={switchOrganization} className="mt-2 flex gap-2">
              <select
                name="orgId"
                defaultValue={org.id}
                className="h-8 flex-1 rounded-md border bg-background px-2 text-sm"
              >
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
              <Button size="sm" variant="outline">
                Switch
              </Button>
            </form>
          )}
          <Link
            href="/onboarding"
            className="mt-2 block text-xs text-muted-foreground hover:underline"
          >
            + Create another business
          </Link>
        </div>
        <nav className="grid gap-1">
          {nav.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              className="rounded-md px-2 py-1.5 text-sm hover:bg-accent"
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto grid gap-2">
          <p className="truncate text-xs text-muted-foreground">{actor.email}</p>
          <form action={signOut}>
            <Button variant="ghost" size="sm" className="w-full justify-start">
              Sign out
            </Button>
          </form>
        </div>
      </aside>
      <main className="flex-1 p-8">{children}</main>
    </div>
  );
}
