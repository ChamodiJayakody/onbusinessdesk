import { getMyProfile } from "@obd/application";
import { getDb } from "@/server/db";
import { avatarUrl } from "@/lib/avatar-url";
import { requireActiveOrg } from "@/server/session";
import { ProfileView } from "./profile-view";

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const { actor, org, myAvatarVersion } = await requireActiveOrg();
  const { error, saved } = await searchParams;
  const me = await getMyProfile(getDb(), actor);
  return (
    <ProfileView
      me={me}
      avatar={avatarUrl(myAvatarVersion)}
      currentOrgId={org.id}
      error={error}
      saved={Boolean(saved)}
    />
  );
}
