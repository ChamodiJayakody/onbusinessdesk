"use client";

import Link from "next/link";
import { useActionState } from "react";
import { CinderLatchButton } from "@/components/buttons/cinder-latch-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { joinFlowAction, type JoinState } from "./actions";

/** Step 1: link + code. Step 2: choose your own password. The last step re-checks everything on the server. */
export function JoinForm({ initialLink }: { initialLink: string }) {
  const [s, action, pending] = useActionState<JoinState, FormData>(joinFlowAction, {
    step: "check",
    link: initialLink,
  });

  if (s.step === "password") {
    return (
      <form action={action} className="grid gap-4">
        <input type="hidden" name="step" value="password" />
        <input type="hidden" name="link" value={s.link ?? ""} />
        <input type="hidden" name="code" value={s.code ?? ""} />
        <p className="rounded-md bg-muted p-3 text-sm">
          You&apos;re joining <strong>{s.orgName}</strong> as <strong>{s.role}</strong>.
        </p>
        <div className="grid gap-1.5">
          <Label htmlFor="email">Your email</Label>
          <Input id="email" value={s.email ?? ""} readOnly />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="fullName">Full name</Label>
          <Input
            id="fullName"
            name="fullName"
            autoComplete="name"
            placeholder="e.g. Nimali Perera"
            required
            minLength={2}
            maxLength={80}
          />
          <p className="text-xs text-muted-foreground">Your team will see this name.</p>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="password">Create your password</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
          />
          <p className="text-xs text-muted-foreground">
            At least 8 characters. Only you will know it.
          </p>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="confirm">Repeat the password</Label>
          <Input
            id="confirm"
            name="confirm"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
          />
        </div>
        {s.error && (
          <p role="alert" className="text-sm text-destructive">
            {s.error}
          </p>
        )}
        {s.message && <p className="text-sm">{s.message}</p>}
        {s.signInHref && (
          <Link href={s.signInHref} className="text-sm font-semibold text-primary hover:underline">
            Go to sign in
          </Link>
        )}
        <CinderLatchButton type="submit" disabled={pending} className="w-full">
          {pending ? "Joining…" : "Create account and join"}
        </CinderLatchButton>
      </form>
    );
  }

  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="step" value="check" />
      <div className="grid gap-1.5">
        <Label htmlFor="link">Invitation link</Label>
        <Input
          id="link"
          name="link"
          required
          defaultValue={s.link ?? ""}
          placeholder="Paste the link you were sent"
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="code">Access code</Label>
        <Input
          id="code"
          name="code"
          required
          autoComplete="off"
          defaultValue={s.code ?? ""}
          placeholder="e.g. K7P4-QX9M"
          className="font-mono tracking-widest uppercase"
        />
        <p className="text-xs text-muted-foreground">
          The person who invited you sends this separately from the link.
        </p>
      </div>
      {s.error && (
        <p role="alert" className="text-sm text-destructive">
          {s.error}
        </p>
      )}
      <CinderLatchButton type="submit" disabled={pending} className="w-full">
        {pending ? "Checking…" : "Continue"}
      </CinderLatchButton>
    </form>
  );
}
