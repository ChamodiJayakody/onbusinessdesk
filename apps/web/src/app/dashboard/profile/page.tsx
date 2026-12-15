import { getMyProfile, syncMyEmail } from "@obd/application";
import { getDb } from "@/server/db";
import { avatarUrl } from "@/lib/avatar-url";
import { requireActiveOrg } from "@/server/session";
import { ProfileView } from "./profile-view";

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    saved?: string;
    email?: string;
    to?: string;
    emailError?: string;
  }>;
}) {
  const { actor, org, myAvatarVersion } = await requireActiveOrg();
  const { error, saved, email, to, emailError } = await searchParams;
  // after a confirmed email change, the app's own record catches up with the sign-in email
  await syncMyEmail(getDb(), actor);
  const me = await getMyProfile(getDb(), actor);
  return (
    <ProfileView
      me={me}
      avatar={avatarUrl(myAvatarVersion)}
      currentOrgId={org.id}
      error={error}
      saved={Boolean(saved)}
      emailState={email === "sent" || email === "half" || email === "changed" ? email : undefined}
      emailTo={to}
      emailError={emailError}
    />
  );
}
