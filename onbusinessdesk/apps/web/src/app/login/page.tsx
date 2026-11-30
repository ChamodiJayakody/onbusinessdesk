import Link from "next/link";
import { AuthFrame } from "@/components/auth-frame";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { signIn, signUp } from "./actions";

/** "/invite?token=abc" → "/join?token=abc" (the page for people with no account yet). */
function joinHref(next?: string) {
  const token = new URLSearchParams(next?.split("?")[1] ?? "").get("token");
  return token ? `/join?token=${encodeURIComponent(token)}` : "/join";
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string; next?: string; mode?: string }>;
}) {
  const { error, message, next, mode } = await searchParams;
  const signingUp = mode === "signup";
  const invited = next?.startsWith("/invite");
  // the tabs are links, so they work without JavaScript and keep ?next=
  const tabHref = (m: "signin" | "signup") => {
    const q = new URLSearchParams();
    if (m === "signup") q.set("mode", "signup");
    if (next) q.set("next", next);
    const s = q.toString();
    return s ? `/login?${s}` : "/login";
  };
  const tab = "flex min-h-[42px] items-center justify-center rounded-md text-sm transition-colors";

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

        <nav
          aria-label="Sign in or create an account"
          className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1"
        >
          <Link
            href={tabHref("signin")}
            aria-current={!signingUp ? "page" : undefined}
            className={cn(
              tab,
              !signingUp
                ? "bg-card font-bold shadow-[0_2px_6px_rgb(18_23_51/0.08)]"
                : "font-semibold text-muted-foreground hover:text-foreground",
            )}
          >
            Sign in
          </Link>
          <Link
            href={tabHref("signup")}
            aria-current={signingUp ? "page" : undefined}
            className={cn(
              tab,
              signingUp
                ? "bg-card font-bold shadow-[0_2px_6px_rgb(18_23_51/0.08)]"
                : "font-semibold text-muted-foreground hover:text-foreground",
            )}
          >
            Create account
          </Link>
        </nav>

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
          <Button type="submit" size="lg">
            {signingUp ? "Create account" : "Sign in"}
          </Button>
        </form>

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
