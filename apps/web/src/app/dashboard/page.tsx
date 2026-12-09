import { HomeView } from "@/components/home/home-view";
import { loadHomeData } from "@/server/home-data";
import { requireActiveOrg } from "@/server/session";

export default async function HomePage() {
  const { actor, org, access } = await requireActiveOrg();
  return <HomeView {...await loadHomeData(actor, org.id, access)} orgName={org.name} />;
}
