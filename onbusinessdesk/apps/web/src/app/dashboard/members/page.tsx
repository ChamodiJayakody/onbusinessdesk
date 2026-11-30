import {
  grantablePermissions,
  listMemberGrants,
  listMembers,
  listPendingInvitations,
  type MemberRow,
} from "@obd/application";
import { canAssignRole, isRoleKey, PERMISSIONS, ROLE_KEYS } from "@obd/domain";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ROLE_LABELS, roleLabel } from "@/lib/roles";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import {
  changeRoleAction,
  revokeInvitationAction,
  setGrantAction,
  setStatusAction,
} from "./actions";
import { InviteCode } from "./invite-code";
import { InviteForm } from "./invite-form";
import { PageHeader } from "@/components/page-header";

const selectClass = "h-8 rounded-md border bg-background px-2 text-sm";

export default async function MembersPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  const { error } = await searchParams;
  const db = getDb();
  const can = (key: keyof typeof access.permissions) => Boolean(access.permissions[key]);

  const members = await listMembers(db, actor, org.id);
  const invites = can("iam.member.invite") ? await listPendingInvitations(db, actor, org.id) : null;
  const grants = can("iam.permission.grant_sensitive")
    ? await listMemberGrants(db, actor, org.id)
    : null;
  const assignable = ROLE_KEYS.filter((r) => canAssignRole(access.roleKey, r)).map((r) => ({
    key: r,
    label: ROLE_LABELS[r],
  }));

  // The buttons only appear where the action is allowed. The server checks again on every click.
  const canManage = (m: MemberRow) =>
    m.userId !== actor.userId && (access.roleKey === "owner" || m.roleKey !== "owner");

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4">
      <PageHeader eyebrow="IT & Administration" title={"Team"} />
      {error && (
        <p className="rounded-md border border-destructive p-3 text-sm text-destructive">{error}</p>
      )}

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
            {members.map((m) => {
              const grantable =
                grants && m.status === "active" && isRoleKey(m.roleKey)
                  ? grantablePermissions(m.roleKey)
                  : [];
              const held = grants?.[m.userId] ?? [];
              return (
                <li key={m.userId} className="grid gap-2 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {m.fullName ?? m.email}
                      {m.userId === actor.userId && (
                        <span className="text-muted-foreground"> (you)</span>
                      )}
                      {m.status !== "active" && (
                        <span className="text-destructive"> · disabled</span>
                      )}
                    </span>

                    {canManage(m) && can("iam.member.change_role") ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <form action={changeRoleAction} className="flex items-center gap-2">
                          <input type="hidden" name="userId" value={m.userId} />
                          <select
                            name="roleKey"
                            defaultValue={m.roleKey}
                            aria-label="Role"
                            className={selectClass}
                          >
                            {assignable.map((r) => (
                              <option key={r.key} value={r.key}>
                                {r.label}
                              </option>
                            ))}
                          </select>
                          <Button size="sm" variant="outline">
                            Change role
                          </Button>
                        </form>
                        {can("iam.member.disable") && (
                          <form action={setStatusAction}>
                            <input type="hidden" name="userId" value={m.userId} />
                            <input
                              type="hidden"
                              name="status"
                              value={m.status === "active" ? "disabled" : "active"}
                            />
                            <Button
                              size="sm"
                              variant={m.status === "active" ? "destructive" : "outline"}
                            >
                              {m.status === "active" ? "Disable" : "Re-enable"}
                            </Button>
                          </form>
                        )}
                      </div>
                    ) : (
                      <span className="text-muted-foreground">{roleLabel(m.roleKey)}</span>
                    )}
                  </div>

                  {grantable.length > 0 && m.userId !== actor.userId && (
                    <div className="grid gap-1 rounded-md bg-muted/40 p-2">
                      <p className="text-xs text-muted-foreground">
                        Extra permissions (Owner only)
                      </p>
                      {grantable.map((key) => {
                        const on = held.includes(key);
                        return (
                          <form
                            key={key}
                            action={setGrantAction}
                            className="flex items-center justify-between gap-2"
                          >
                            <input type="hidden" name="userId" value={m.userId} />
                            <input type="hidden" name="permissionKey" value={key} />
                            <input type="hidden" name="granted" value={on ? "false" : "true"} />
                            <span>
                              {PERMISSIONS[key].description}
                              <span className="text-muted-foreground"> · {on ? "on" : "off"}</span>
                            </span>
                            <Button size="sm" variant="ghost">
                              {on ? "Turn off" : "Turn on"}
                            </Button>
                          </form>
                        );
                      })}
                    </div>
                  )}
                </li>
              );
            })}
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
                <li key={i.id} className="grid gap-2 py-2">
                  <div className="flex items-center justify-between gap-4">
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
                  </div>
                  <InviteCode invitationId={i.id} hasCode={i.hasCode} locked={i.codeLocked} />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
