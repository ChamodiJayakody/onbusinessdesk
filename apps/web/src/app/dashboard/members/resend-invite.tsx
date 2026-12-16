"use client";

import { Mail } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { resendInvitationAction } from "./actions";

/** "Email it again": a fresh link and code go to the invited address (the old ones stop working). */
export function ResendInvite({ invitationId }: { invitationId: string }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await resendInvitationAction(invitationId);
            setMsg(
              r.ok
                ? { ok: true, text: "Sent, with a new link and code." }
                : { ok: false, text: r.error ?? "Not sent." },
            );
          })
        }
      >
        <Mail className="size-3.5" aria-hidden />
        {pending ? "Sending…" : "Email it again"}
      </Button>
      {msg && (
        <span className={msg.ok ? "text-xs text-[#13703f]" : "text-xs text-destructive"}>
          {msg.text}
        </span>
      )}
    </div>
  );
}
