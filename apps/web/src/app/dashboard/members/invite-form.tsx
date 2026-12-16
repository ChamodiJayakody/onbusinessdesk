"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { inviteMemberAction, type InviteState } from "./actions";
import { InviteCode } from "./invite-code";

export function InviteForm({ roles }: { roles: { key: string; label: string }[] }) {
  const [state, action, pending] = useActionState<InviteState, FormData>(inviteMemberAction, {});

  return (
    <div className="grid gap-4">
      <form action={action} className="grid gap-3 sm:grid-cols-[1fr_180px_auto] sm:items-end">
        <div className="grid gap-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" required placeholder="name@company.lk" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="roleKey">Role</Label>
          <select
            id="roleKey"
            name="roleKey"
            defaultValue="member"
            className="h-9 rounded-md border bg-background px-2 text-sm"
          >
            {roles.map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" disabled={pending}>
          {pending ? "Inviting…" : "Invite"}
        </Button>
      </form>
      {state.error && <p className="text-sm text-destructive">{state.error}</p>}
      {state.emailed && (
        <div
          role="status"
          className="grid gap-1 rounded-md bg-[#e2f5ea] p-3 text-sm text-[#13703f]"
        >
          <p className="font-semibold">Invitation emailed to {state.email}.</p>
          <p>
            The email has their link and access code. If it doesn&apos;t arrive, use{" "}
            <strong>Email it again</strong> or copy them under Pending invitations.
          </p>
        </div>
      )}
      {state.emailFailed && (
        <p className="text-sm text-[#8a5300]">
          The invitation email couldn&apos;t be sent, so send the link and code yourself:
        </p>
      )}
      {state.link && !state.emailed && (
        <div className="grid gap-2 rounded-md border bg-muted/40 p-3 text-sm">
          <p>
            Invitation created for <strong>{state.email}</strong>. Send them this link (valid for 7
            days; you can copy it again later under Pending invitations):
          </p>
          <Input readOnly value={state.link} onFocus={(e) => e.currentTarget.select()} />
          {state.invitationId && (
            <>
              <p className="mt-1">
                Then press <strong>Generate code</strong> and send the code in a{" "}
                <strong>separate message</strong>. They need both to join.
              </p>
              <InviteCode invitationId={state.invitationId} hasCode={false} locked={false} />
            </>
          )}
        </div>
      )}
    </div>
  );
}
