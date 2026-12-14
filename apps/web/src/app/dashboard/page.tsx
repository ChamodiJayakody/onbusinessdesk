import { FormError } from "@/components/form-error";
import { HomeView } from "@/components/home/home-view";
import { loadHomeData } from "@/server/home-data";
import { requireActiveOrg } from "@/server/session";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  const { error } = await searchParams;
  return (
    <div className="grid gap-4">
      <FormError message={error} />
      <HomeView {...await loadHomeData(actor, org.id, access, org.offering)} />
    </div>
  );
}
