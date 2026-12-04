"use client";

import { Check, Copy, Link2, RefreshCw } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { renewLinkAction } from "./actions";

/**
 * The invitation link for a pending invitation, always available to copy again.
 * "New link" replaces it (the old link stops working), e.g. if it was sent to the wrong place.
 */
export function InviteLink({ invitationId, link }: { invitationId: string; link: string | null }) {
  const [current, setCurrent] = useState(link);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  async function copy() {
    if (!current) return;
    try {
      await navigator.clipboard.writeText(current);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // the link is on screen and can be selected by hand
    }
  }

  function renew() {
    if (current && !confirm("Make a new link? The old link will stop working.")) return;
    setError("");
    start(async () => {
      const r = await renewLinkAction(invitationId);
      if (r.link) setCurrent(r.link);
      else setError(r.error ?? "Could not make a new link.");
    });
  }

  return (
    <div className="grid gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {current ? (
          <>
            <Input
              readOnly
              value={current}
              aria-label="Invitation link"
              onFocus={(e) => e.currentTarget.select()}
              className="h-8 min-w-0 flex-1 font-mono text-xs"
            />
            <Button type="button" size="sm" variant="outline" onClick={copy}>
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copied ? "Copied" : "Copy link"}
            </Button>
          </>
        ) : (
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Link2 className="size-3.5" aria-hidden /> This older invitation&apos;s link can&apos;t
            be shown. Make a new one.
          </span>
        )}
        <Button type="button" size="sm" variant="ghost" onClick={renew} disabled={pending}>
          <RefreshCw className="size-3.5" aria-hidden /> {pending ? "Making…" : "New link"}
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
