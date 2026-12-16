import { planFor } from "@obd/domain";
import { getMyAccess } from "@obd/application";
import { ArrowRight, Building2, KeyRound, Plus, CreditCard } from "lucide-react";
import Link from "next/link";
import { switchOrganization } from "@/app/dashboard/actions";
import { signOut } from "@/app/login/actions";
import { BusinessTile } from "@/components/account-menu";
import { HomeView } from "@/components/home/home-view";
import { SitePage, SiteHeader } from "@/components/site/site-header";
import { ScaledPreview } from "@/components/site/scaled-preview";
import { Button } from "@/components/ui/button";
import { avatarUrl } from "@/lib/avatar-url";
import { initials } from "@/lib/initials";
import { logoUrl } from "@/lib/logo-url";
import { themeStyle } from "@/lib/theme";
import type { Offering } from "@obd/domain";
import { roleLabel } from "@/lib/roles";
import { getDb } from "@/server/db";
import { loadHomeData } from "@/server/home-data";
import { loadMyWorkspace, requireActor } from "@/server/session";

/** What a tile shows: the business's own home page, small. If it can't be loaded, just the name. */
async function previewOf(
  actor: Awaited<ReturnType<typeof requireActor>>,
  orgId: string,
  offering: Offering,
) {
  try {
    const access = await getMyAccess(getDb(), actor, orgId);
    if (!access) return null;
    return await loadHomeData(actor, orgId, access, offering);
  } catch {
    return null;
  }
}

export default async function ChoosePage() {
  const { actor, orgs, myName, myAvatarVersion } = await loadMyWorkspace();
  const photo = avatarUrl(myAvatarVersion);

  const header = (
    <SiteHeader>
      <span className="hidden text-sm text-muted-foreground sm:inline">{actor.email}</span>
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- a small private photo with a versioned URL
        <img src={photo} alt="" className="size-8 rounded-full bg-white object-cover" />
      ) : (
        <span
          aria-hidden
          className="flex size-8 items-center justify-center rounded-full bg-gradient-to-br from-[#fbbf24] to-[#f43f5e] text-xs font-bold text-[#1b1206]"
        >
          {initials(myName ?? actor.email)}
        </span>
      )}
      <form action={signOut}>
        <Button variant="outline" size="sm" className="bg-white">
          Sign out
        </Button>
      </form>
    </SiteHeader>
  );

  // A new person: do they start a business or join one they were invited to?
  if (orgs.length === 0) {
    return (
      <SitePage plain>
        {header}
        <main className="mx-auto mt-14 grid w-full max-w-[860px] gap-6">
          <div className="text-center">
            <h1 className="text-3xl font-extrabold tracking-tight">
              Welcome. How are you joining?
            </h1>
            <p className="mt-2 text-muted-foreground">
              Pick the one that fits. You can do the other later.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Link
              href="/onboarding"
              className="group grid gap-3 rounded-lg border bg-card p-6 hover:border-primary"
            >
              <span className="flex size-11 items-center justify-center rounded-md bg-secondary text-primary">
                <Building2 className="size-5" aria-hidden />
              </span>
              <span className="text-lg font-bold">I&apos;m setting up a business</span>
              <span className="text-sm text-muted-foreground">
                You&apos;ll be its Owner. Name it, add your team and start working.
              </span>
              <span className="flex items-center gap-1 text-sm font-semibold text-primary">
                Create a business{" "}
                <ArrowRight
                  className="size-4 transition-transform group-hover:translate-x-0.5"
                  aria-hidden
                />
              </span>
            </Link>
            <Link
              href="/invite"
              className="group grid gap-3 rounded-lg border bg-card p-6 hover:border-primary"
            >
              <span className="flex size-11 items-center justify-center rounded-md bg-secondary text-primary">
                <KeyRound className="size-5" aria-hidden />
              </span>
              <span className="text-lg font-bold">I&apos;m joining with an invitation</span>
              <span className="text-sm text-muted-foreground">
                Paste the link and the access code your admin gave you, as a team member.
              </span>
              <span className="flex items-center gap-1 text-sm font-semibold text-primary">
                Join a business{" "}
                <ArrowRight
                  className="size-4 transition-transform group-hover:translate-x-0.5"
                  aria-hidden
                />
              </span>
            </Link>
          </div>
        </main>
      </SitePage>
    );
  }

  const previews = await Promise.all(orgs.map((o) => previewOf(actor, o.id, o.offering)));

  return (
    <SitePage plain>
      {header}
      <main className="mx-auto mt-10 grid w-full max-w-[1100px] gap-6">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Your businesses</h1>
          <p className="mt-1.5 text-muted-foreground">Open one to start working.</p>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {orgs.map((o, i) => {
            const preview = previews[i];
            return (
              <li
                data-reveal
                key={o.id}
                style={themeStyle(o)}
                className="group relative overflow-hidden rounded-lg border bg-card transition-shadow focus-within:ring-2 focus-within:ring-primary hover:border-primary"
              >
                <div className="aspect-[16/10] border-b bg-background">
                  {preview ? (
                    <ScaledPreview>
                      <div className="bg-background p-6">
                        <HomeView {...preview} actionsAllowed={[]} />
                      </div>
                    </ScaledPreview>
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                      Preview not available
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-3 p-3.5">
                  <BusinessTile name={o.name} logoUrl={logoUrl(o.id, o.logoVersion)} />
                  <span className="grid min-w-0">
                    <span className="truncate font-bold">{o.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {roleLabel(o.roleKey, o.roleName)} · {planFor(o.planKey).name} plan
                    </span>
                  </span>
                  <ArrowRight
                    className="ml-auto size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                    aria-hidden
                  />
                </div>
                {/* the Owner can go straight to the plan; above the whole-tile button */}
                {o.roleKey === "owner" && (
                  <form action={switchOrganization} className="absolute top-2.5 right-2.5 z-10">
                    <input type="hidden" name="orgId" value={o.id} />
                    <input type="hidden" name="next" value="/dashboard/billing" />
                    <button
                      type="submit"
                      className="flex items-center gap-1.5 rounded-md border bg-card/95 px-2.5 py-1.5 text-xs font-semibold shadow-sm hover:border-primary active:scale-[0.97]"
                    >
                      <CreditCard className="size-3.5" aria-hidden /> Plan and billing
                    </button>
                  </form>
                )}
                {/* the whole tile is one button; the picture above is only a picture */}
                <form action={switchOrganization} className="absolute inset-0">
                  <input type="hidden" name="orgId" value={o.id} />
                  <button
                    type="submit"
                    className="size-full cursor-pointer focus:outline-none"
                    aria-label={`Open ${o.name}`}
                  />
                </form>
              </li>
            );
          })}
          <li data-reveal>
            <Link
              href="/onboarding"
              className="flex aspect-[16/10] flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-[#cfc9bf] bg-white/70 text-[#17181c] transition-colors hover:border-[#fb923c]/70 hover:bg-white sm:aspect-auto sm:h-full sm:min-h-[200px]"
            >
              <span className="flex size-14 items-center justify-center rounded-full bg-gradient-to-b from-[#3a3a3a] to-[#101010] text-[#fdba74] shadow-[0_10px_24px_rgb(23_24_28/0.18)]">
                <Plus className="size-7" strokeWidth={2.2} aria-hidden />
              </span>
              <span className="font-bold">New business</span>
            </Link>
          </li>
        </ul>
        <p className="text-sm text-muted-foreground">
          Invited to another business?{" "}
          <Link href="/invite" className="font-semibold text-primary hover:underline">
            Join with a link and code
          </Link>
        </p>
      </main>
    </SitePage>
  );
}
