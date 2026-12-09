import Link from "next/link";
import { AuthFrame } from "@/components/auth-frame";
import { CinderLatchButton } from "@/components/buttons/cinder-latch-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signIn, signUp } from "@/app/login/actions";

/** "/invite?token=abc" → "/join?token=abc" (the page for people with no account yet). */
function joinHref(next?: string) {
  const token = new URLSearchParams(next?.split("?")[1] ?? "").get("token");
  return token ? `/join?token=${encodeURIComponent(token)}` : "/join";
}

/** "/login" or "/signup", keeping ?next= so an invitation link survives the switch. */
function pageHref(path: "/login" | "/signup", next?: string) {
  return next ? `${path}?next=${encodeURIComponent(next)}` : path;
}

/**
 * The sign-in page and the create-account page share this form: they are two separate addresses
 * (/login and /signup), so the landing page can link straight to each.
 */
export function AuthForm({
  mode,
  error,
  message,
  next,
}: {
  mode: "signin" | "signup";
  error?: string;
  message?: string;
  next?: string;
}) {
  const signingUp = mode === "signup";
  const invited = next?.startsWith("/invite");

  return (
    <AuthFrame hero>
      <div className="grid gap-6">
        <div>
          <h2 className="text-[26px] font-extrabold tracking-tight">
            {signingUp ? "Create your account" : "Welcome back"}
          </h2>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {invited
              ? "Use the email address your invitation was sent to."
              : signingUp
                ? "It takes a minute. You'll create your business next."
                : "Sign in to your account."}
          </p>
        </div>

        {invited && (
          <p className="rounded-md bg-muted p-3 text-sm">
            New here, with an access code?{" "}
            <Link href={joinHref(next)} className="font-semibold text-primary hover:underline">
              Join with your invitation
            </Link>
            . Already have an account? Sign in below.
          </p>
        )}

        <form action={signingUp ? signUp : signIn} className="grid gap-4">
          <input type="hidden" name="next" value={next ?? ""} />
          {signingUp && (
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
                className="h-12"
              />
              <p className="text-xs text-muted-foreground">Your team will see this name.</p>
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@business.lk"
              required
              className="h-12"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete={signingUp ? "new-password" : "current-password"}
              required
              minLength={8}
              className="h-12"
            />
            {signingUp && <p className="text-xs text-muted-foreground">At least 8 characters.</p>}
          </div>
          {error && (
            <p role="alert" className="rounded-md bg-[#fff0f0] px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
          {message && (
            <p
              role="status"
              className="rounded-md bg-secondary px-3 py-2 text-sm text-secondary-foreground"
            >
              {message}
            </p>
          )}
          <CinderLatchButton type="submit" className="w-full">
            {signingUp ? "Create account" : "Sign in"}
          </CinderLatchButton>
        </form>

        <p className="text-center text-sm text-muted-foreground">
          {signingUp ? "Already have an account? " : "New here? "}
          <Link
            href={pageHref(signingUp ? "/login" : "/signup", next)}
            className="font-semibold text-primary hover:underline"
          >
            {signingUp ? "Sign in" : "Create an account"}
          </Link>
        </p>

        {!invited && (
          <p className="text-center text-[13px] text-muted-foreground">
            Invited by your team?{" "}
            <Link href="/join" className="font-semibold text-primary hover:underline">
              Join with your invitation
            </Link>
          </p>
        )}
      </div>
    </AuthFrame>
  );
}
