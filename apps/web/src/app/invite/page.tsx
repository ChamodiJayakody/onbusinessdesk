import { previewInvitation } from "@obd/application";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { roleLabel } from "@/lib/roles";
import { getDb } from "@/server/db";
import { requireActor } from "@/server/session";
import { signOut } from "../login/actions";
import { acceptInvitationAction } from "./actions";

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

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Invitation</CardTitle>
          <CardDescription>Signed in as {actor.email}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {preview.status === "ok" && (
            <form action={acceptInvitationAction} className="grid gap-4">
              <input type="hidden" name="token" value={token} />
              <p className="text-sm">
                You have been invited to join <strong>{preview.orgName}</strong> as{" "}
                <strong>{roleLabel(preview.roleKey)}</strong>.
              </p>
              {error && <p className="text-sm text-destructive">{error}</p>}
              <Button type="submit">Accept and join</Button>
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
        </CardContent>
      </Card>
    </main>
  );
}
