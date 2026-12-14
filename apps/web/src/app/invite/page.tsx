import { previewInvitation } from "@obd/application";
import { CinderLatchButton } from "@/components/buttons/cinder-latch-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthFrame } from "@/components/auth-frame";
import { roleLabel } from "@/lib/roles";
import { getDb } from "@/server/db";
import { requireActor } from "@/server/session";
import { signOut } from "../login/actions";
import { acceptInvitationAction, openInvitationAction } from "./actions";

const MESSAGES = {
  invalid: "This invitation link is not valid. Check you copied the whole link.",
  expired: "This invitation has expired. Ask the person who invited you for a new one.",
  used: "This invitation has already been used or was cancelled.",
} as const;

export default async function InvitePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const actor = await requireActor();
  const { token = "", error } = await searchParams;
  const preview = await previewInvitation(getDb(), actor, token);

  // opened without a link (from "Join with an invitation"): ask for it
  if (!token) {
    return (
      <AuthFrame>
        <div className="grid gap-5">
          <div>
            <h1 className="text-[22px] font-extrabold tracking-tight">Join with an invitation</h1>
            <p className="mt-1 text-sm text-muted-foreground">Signed in as {actor.email}</p>
          </div>
          <form action={openInvitationAction} className="grid gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="link">Invitation link</Label>
              <Input id="link" name="link" required placeholder="Paste the link you were sent" />
            </div>
            <CinderLatchButton type="submit" className="w-full">
              Continue
            </CinderLatchButton>
          </form>
        </div>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame>
      <div className="grid gap-6">
        <div>
          <h1 className="text-[26px] font-extrabold tracking-tight">Invitation</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">Signed in as {actor.email}</p>
        </div>
        <div className="grid gap-4">
          {preview.status === "ok" && (
            <form action={acceptInvitationAction} className="grid gap-4">
              <input type="hidden" name="token" value={token} />
              <p className="text-sm">
                You have been invited to join <strong>{preview.orgName}</strong> as{" "}
                <strong>{roleLabel(preview.roleKey, preview.roleName)}</strong>.
              </p>
              {preview.needsCode && (
                <div className="grid gap-1.5">
                  <Label htmlFor="code">Access code</Label>
                  <Input
                    id="code"
                    name="code"
                    required
                    autoComplete="off"
                    placeholder="e.g. K7P4-QX9M"
                    className="font-mono tracking-widest uppercase"
                  />
                  <p className="text-xs text-muted-foreground">
                    The person who invited you sends this separately from the link.
                  </p>
                </div>
              )}
              {error && <p className="text-sm text-destructive">{error}</p>}
              <CinderLatchButton type="submit" className="w-full">
                Accept and join
              </CinderLatchButton>
            </form>
          )}
          {preview.status === "wrong_email" && (
            <>
              <p className="text-sm">
                This invitation was sent to <strong>{preview.email}</strong>. Sign out, then sign in
                or create an account with that email, and open the link again.
              </p>
              <form action={signOut}>
                <Button variant="outline">Sign out</Button>
              </form>
            </>
          )}
          {(preview.status === "invalid" ||
            preview.status === "expired" ||
            preview.status === "used") && (
            <p className="text-sm text-destructive">{MESSAGES[preview.status]}</p>
          )}
        </div>
      </div>
    </AuthFrame>
  );
}
