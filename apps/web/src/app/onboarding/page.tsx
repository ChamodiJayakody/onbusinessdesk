import { listMyOrganizations } from "@obd/application";
import { SITE_BACKGROUND, SiteHeader } from "@/components/site/site-header";
import { SetupWizard } from "@/components/setup/setup-wizard";
import { getDb } from "@/server/db";
import { requireActor } from "@/server/session";
import { createOrganizationAction } from "./actions";

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const actor = await requireActor();
  const { error } = await searchParams;
  const hasBusiness = (await listMyOrganizations(getDb(), actor)).length > 0;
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
