import { SITE_BACKGROUND, SiteHeader } from "@/components/site/site-header";
import { SetupWizard } from "@/components/setup/setup-wizard";
import { loadMyWorkspace } from "@/server/session";
import { createOrganizationAction } from "./actions";

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { actor, orgs } = await loadMyWorkspace();
  const { error } = await searchParams;
  const hasBusiness = orgs.length > 0;
  return (
    <div className={SITE_BACKGROUND}>
      <SiteHeader />
      <main className="mt-10">
        <SetupWizard
          action={createOrganizationAction}
          error={error}
          title={hasBusiness ? "Create another business" : "Set up your business"}
          email={actor.email}
        />
      </main>
    </div>
  );
}
