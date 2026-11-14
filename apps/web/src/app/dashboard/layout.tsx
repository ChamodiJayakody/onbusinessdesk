import Link from "next/link";
import { Button } from "@/components/ui/button";
import { requireActiveOrg } from "@/server/session";
import { signOut } from "../login/actions";
import { switchOrganization } from "./actions";

const NAV = [
  { href: "/dashboard", label: "Home" },
  { href: "/dashboard/members", label: "Team" },
  { href: "/dashboard", label: "Projects (week 3)" },
  { href: "/dashboard", label: "Finance (week 4)" },
  { href: "/dashboard", label: "Ask AI (week 7)" },
  { href: "/dashboard/settings", label: "Settings" },
];

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { actor, org, orgs } = await requireActiveOrg();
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
        </div>
        <nav className="grid gap-1">
          {NAV.map((item) => (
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
