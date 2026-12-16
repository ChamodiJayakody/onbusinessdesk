import Link from "next/link";
import { Camera, Pencil } from "lucide-react";
import { Avatar } from "@/components/profile/avatar";
import { displayName } from "@obd/domain";
import {
  grantablePermissions,
  listMemberGrants,
  listMembers,
  listCustomRoles,
  listPendingInvitations,
  memberPhotoState,
  type MemberRow,
} from "@obd/application";
import {
  canAssignCustomRole,
  canAssignRole,
  isRoleKey,
  PERMISSIONS,
  permissionsWithin,
  ROLE_KEYS,
  roleChoiceOf,
} from "@obd/domain";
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
import { MemberPhotoForm } from "./member-photo-form";
import { Modal } from "@/components/modal";
import { InviteForm } from "./invite-form";
import { InviteLink } from "./invite-link";
import { ResendInvite } from "./resend-invite";
import { emailConfigured } from "@/server/email";
import { inviteLink } from "@/lib/invite-link";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/section/empty-state";
import { ListToolbar, matches } from "@/components/section/list-toolbar";
import { SectionTabs, type SectionTab } from "@/components/section/section-tabs";
import { cn } from "@/lib/utils";
import { listView } from "@/server/list-view";

const selectClass = "h-8 rounded-md border bg-background px-2 text-sm";

const TABS = ["members", "pending", "invite"] as const;
type Tab = (typeof TABS)[number];

export default async function MembersPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    tab?: string;
    q?: string;
    view?: string;
    photo?: string;
  }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  const sp = await searchParams;
  const db = getDb();
  const can = (key: keyof typeof access.permissions) => Boolean(access.permissions[key]);
  const canInvite = can("iam.member.invite");
  const canEmail = emailConfigured();
  const tab: Tab =
    TABS.includes(sp.tab as Tab) && (sp.tab === "members" || canInvite)
      ? (sp.tab as Tab)
      : "members";
  const view = await listView(sp.view, "members");

  const [members, invites, grants, customRoles] = await Promise.all([
    listMembers(db, actor, org.id),
    canInvite ? listPendingInvitations(db, actor, org.id) : null,
    can("iam.permission.grant_sensitive") ? listMemberGrants(db, actor, org.id) : null,
    listCustomRoles(db, actor, org.id),
  ]);
  const canSetPhoto = can("iam.member.change_role");
  const photoFor = canSetPhoto ? members.find((m) => m.userId === sp.photo) : undefined;
  const photoState = photoFor ? await memberPhotoState(db, actor, org.id, photoFor.userId) : null;
  // Roles I can give: built-in ones, then the business's own. The server checks again.
  const mine = access.customRole;
  const assignable = [
    ...ROLE_KEYS.filter((r) =>
      mine ? r === "member" || r === "viewer" : canAssignRole(access.roleKey, r),
    ).map((r) => ({ key: r as string, label: ROLE_LABELS[r] })),
    ...customRoles
      .filter((c) =>
        mine
          ? permissionsWithin(c.permissions, access.permissions)
          : canAssignCustomRole(access.roleKey, c.permissions),
      )
      .map((c) => ({ key: roleChoiceOf(c.id), label: c.name })),
  ];
  const roleOf = (m: MemberRow) => roleLabel(m.roleKey, m.roleName);

  // The buttons only appear where the action is allowed. The server checks again on every click.
  const canManage = (m: MemberRow) =>
    m.userId !== actor.userId &&
    (mine
      ? m.roleKey === "viewer" || m.roleKey === "member"
      : access.roleKey === "owner" || (access.roleKey === "admin" && m.roleKey !== "owner"));
  const href = (t: Tab) => (t === "members" ? "/dashboard/members" : `/dashboard/members?tab=${t}`);
  const tabs: SectionTab[] = [
    { key: "members", label: "Members", href: href("members"), count: members.length },
    ...(invites
      ? [
          {
            key: "pending",
            label: "Pending invitations",
            href: href("pending"),
            count: invites.pending.length,
          },
        ]
      : []),
    { key: "roles", label: "Roles", href: "/dashboard/members/roles", count: customRoles.length },
    ...(invites
      ? [{ key: "invite", label: "Invite someone", href: href("invite"), create: true }]
      : []),
  ];
  const shown = members.filter((m) => matches(sp.q, m.fullName, m.email, roleOf(m)));

  const roleControl = (m: MemberRow) =>
    canManage(m) && can("iam.member.change_role") ? (
      <details className="group">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 [&::-webkit-details-marker]:hidden">
          <span>{roleOf(m)}</span>
          <span className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-muted-foreground group-open:hidden hover:bg-muted hover:text-foreground">
            <Pencil className="size-3" aria-hidden /> Change
          </span>
        </summary>
        <form action={changeRoleAction} className="mt-2 flex items-center gap-2">
          <input type="hidden" name="userId" value={m.userId} />
          <select
            name="roleKey"
            defaultValue={m.customRoleId ? roleChoiceOf(m.customRoleId) : m.roleKey}
            aria-label="Role"
            className={selectClass}
          >
            {assignable.map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
              </option>
            ))}
          </select>
          <Button size="sm">Save</Button>
        </form>
      </details>
    ) : (
      <span>{roleOf(m)}</span>
    );

  const statusControl = (m: MemberRow) =>
    canManage(m) && can("iam.member.disable") ? (
      <form action={setStatusAction}>
        <input type="hidden" name="userId" value={m.userId} />
        <input type="hidden" name="status" value={m.status === "active" ? "disabled" : "active"} />
        <Button size="sm" variant={m.status === "active" ? "ghost" : "outline"}>
          {m.status === "active" ? "Disable" : "Re-enable"}
        </Button>
      </form>
    ) : null;

  const statusPill = (m: MemberRow) => (
    <span
      className={cn(
        "shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold",
        m.status === "active" ? "bg-[#e2f5ea] text-[#13703f]" : "bg-[#ffe9ea] text-destructive",
      )}
    >
      {m.status === "active" ? "Active" : "Disabled"}
    </span>
  );

  const grantsFor = (m: MemberRow) => {
    const grantable =
      grants &&
      m.status === "active" &&
      !m.customRoleId &&
      isRoleKey(m.roleKey) &&
      m.userId !== actor.userId
        ? grantablePermissions(m.roleKey)
        : [];
    if (grantable.length === 0) return null;
    const held = grants?.[m.userId] ?? [];
    return (
      <details className="text-sm">
        <summary className="cursor-pointer text-xs font-semibold text-muted-foreground">
          Extra permissions ({held.length})
        </summary>
        <div className="mt-2 grid gap-1 rounded-md bg-muted/40 p-2">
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
      </details>
    );
  };

  const who = (m: MemberRow) => (
    <div className="flex min-w-0 items-center gap-3">
      {canSetPhoto ? (
        <Link
          href={`/dashboard/members?photo=${m.userId}`}
          scroll={false}
          title="Add or change photo"
          aria-label={`Photo of ${displayName(m.fullName, m.email)}`}
          className="group/photo relative shrink-0 rounded-full"
        >
          <Avatar
            name={displayName(m.fullName, m.email)}
            userId={m.userId}
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-bold text-secondary-foreground"
          />
          <span className="absolute -right-1 -bottom-1 flex size-4.5 items-center justify-center rounded-full border bg-card text-muted-foreground group-hover/photo:text-foreground">
            <Camera className="size-2.5" aria-hidden />
          </span>
        </Link>
      ) : (
        <Avatar
          name={displayName(m.fullName, m.email)}
          userId={m.userId}
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-bold text-secondary-foreground"
        />
      )}
      <div className="min-w-0">
        <p className="truncate font-semibold">
          {displayName(m.fullName, m.email)}
          {m.userId === actor.userId && <span className="text-muted-foreground"> (you)</span>}
        </p>
        <p className="truncate text-xs text-muted-foreground">{m.email}</p>
      </div>
    </div>
  );

  return (
    <div className="grid w-full gap-4">
      <PageHeader eyebrow="IT & Administration" title="Team & access" />
      <SectionTabs tabs={tabs} active={tab} />
      {sp.error && (
        <p className="rounded-md border border-destructive p-3 text-sm text-destructive">
          {sp.error}
        </p>
      )}

      {photoFor && photoState && (
        <Modal
          title={`Photo: ${displayName(photoFor.fullName, photoFor.email)}`}
          closeHref="/dashboard/members"
        >
          <MemberPhotoForm
            userId={photoFor.userId}
            name={displayName(photoFor.fullName, photoFor.email)}
            ownPhoto={photoState.ownPhoto}
            businessPhoto={photoState.businessPhoto}
          />
        </Modal>
      )}

      {tab === "invite" && invites && (
        <Card className="max-w-3xl">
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

      {tab === "pending" &&
        invites &&
        (invites.pending.length === 0 ? (
          <EmptyState
            title="No pending invitations"
            action={{ label: "Invite someone", href: href("invite") }}
          />
        ) : (
          <ul className="grid gap-3">
            {invites.pending.map((i) => (
              <li key={i.id} className="grid gap-3 rounded-lg border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm">
                    <span className="font-semibold">{i.email}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      · {roleLabel(i.roleKey, i.roleName)} · expires{" "}
                      {i.expiresAt.toISOString().slice(0, 10)}
                    </span>
                  </p>
                  <form action={revokeInvitationAction}>
                    <input type="hidden" name="invitationId" value={i.id} />
                    <Button variant="outline" size="sm">
                      Cancel invitation
                    </Button>
                  </form>
                </div>
                {canEmail && <ResendInvite invitationId={i.id} />}
                <InviteLink invitationId={i.id} link={i.token ? inviteLink(i.token) : null} />
                <InviteCode invitationId={i.id} hasCode={i.hasCode} locked={i.codeLocked} />
              </li>
            ))}
          </ul>
        ))}

      {tab === "members" && (
        <>
          <ListToolbar list="members" placeholder="Search by name, email or role" view={view} />
          {shown.length === 0 ? (
            <EmptyState title="Nobody matches your search" />
          ) : view === "cards" ? (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {shown.map((m) => (
                <li
                  key={m.userId}
                  className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-3 rounded-lg border bg-card p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    {who(m)}
                    {statusPill(m)}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    {roleControl(m)}
                    {statusControl(m)}
                  </div>
                  {grantsFor(m)}
                </li>
              ))}
            </ul>
          ) : (
            <div className="overflow-x-auto rounded-lg border bg-card">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Person</th>
                    <th className="px-4 py-2.5 font-semibold">Role</th>
                    <th className="px-4 py-2.5 font-semibold">Status</th>
                    <th className="px-4 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {shown.map((m) => (
                    <tr key={m.userId} className="align-top hover:bg-muted/40">
                      <td className="px-4 py-2.5">
                        {who(m)}
                        <div className="mt-2 pl-12">{grantsFor(m)}</div>
                      </td>
                      <td className="px-4 py-2.5">{roleControl(m)}</td>
                      <td className="px-4 py-2.5">{statusPill(m)}</td>
                      <td className="px-4 py-2.5 text-right">{statusControl(m)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
