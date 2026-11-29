"use client";

import { Check, Copy, KeyRound } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { generateCodeAction } from "./actions";

/**
 * "Generate code": makes the one-time access code for an invitation and shows it once, so the
 * admin can hand it over separately from the link. Generating again replaces the old code.
 */
export function InviteCode({
  invitationId,
  hasCode,
  locked,
}: {
  invitationId: string;
  hasCode: boolean;
  locked: boolean;
}) {
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  function generate() {
    setError("");
    setCopied(false);
    start(async () => {
      const r = await generateCodeAction(invitationId);
      if (r.code) setCode(r.code);
      else setError(r.error ?? "Could not make a code.");
    });
  }

  async function copy() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      // the code is on screen and can be selected by hand
    }
  }

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" onClick={generate} disabled={pending}>
          <KeyRound className="size-3.5" aria-hidden />
          {pending ? "Making…" : hasCode || code ? "New code" : "Generate code"}
        </Button>
        {!code && (
          <span className="text-xs text-muted-foreground">
            {locked
              ? "Locked after too many wrong tries. Make a new code."
              : hasCode
                ? "A code exists (it was shown once). Make a new one if it was lost."
                : "No code yet. The person can't join without one."}
          </span>
        )}
      </div>
      {code && (
        <div className="flex flex-wrap items-center gap-3 rounded-md border bg-card p-3">
          <span
            data-testid="invite-code"
            className="font-mono text-2xl font-bold tracking-[0.12em] select-all"
          >
            {code}
          </span>
          <Button type="button" size="sm" variant="outline" onClick={copy}>
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            {copied ? "Copied" : "Copy"}
          </Button>
          <p className="basis-full text-xs text-muted-foreground">
            Shown only once. Send it in a different message from the link. It stops working after 5
            wrong tries or when you make a new code.
          </p>
        </div>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
