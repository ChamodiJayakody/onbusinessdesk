import { listMembers, listPendingInvitations } from "@obd/application";
import { canAssignRole, ROLE_KEYS } from "@obd/domain";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ROLE_LABELS, roleLabel } from "@/lib/roles";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { revokeInvitationAction } from "./actions";
import { InviteForm } from "./invite-form";

export default async function MembersPage() {
  const { actor, org, access } = await requireActiveOrg();
  const db = getDb();
  const members = await listMembers(db, actor, org.id);
  const canInvite = Boolean(access.permissions["iam.member.invite"]);
  const invites = canInvite ? await listPendingInvitations(db, actor, org.id) : null;
  const assignable = ROLE_KEYS.filter((r) => canAssignRole(access.roleKey, r)).map((r) => ({
    key: r,
    label: ROLE_LABELS[r],
  }));

  return (
    <div className="grid max-w-3xl gap-6">
      <h1 className="text-2xl font-semibold">Team</h1>

      {invites && (
        <Card>
          <CardHeader>
            <CardTitle>Invite someone</CardTitle>
            <CardDescription>
              Seats used: {invites.seatsUsed} of {invites.seatLimit} (pending invitations hold a
              seat).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <InviteForm roles={assignable} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Members</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="divide-y text-sm">
            {members.map((m) => (
              <li key={m.userId} className="flex items-center justify-between py-2">
                <span>
                  {m.fullName ?? m.email}
                  {m.userId === actor.userId && (
                    <span className="text-muted-foreground"> (you)</span>
                  )}
                </span>
                <span className="text-muted-foreground">
                  {roleLabel(m.roleKey)}
                  {m.status !== "active" && ` · ${m.status}`}
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {invites && invites.pending.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Pending invitations</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {invites.pending.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-4 py-2">
                  <span>
                    {i.email}{" "}
                    <span className="text-muted-foreground">· {roleLabel(i.roleKey)}</span>
                  </span>
                  <form action={revokeInvitationAction}>
                    <input type="hidden" name="invitationId" value={i.id} />
                    <Button variant="outline" size="sm">
                      Cancel
                    </Button>
                  </form>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
