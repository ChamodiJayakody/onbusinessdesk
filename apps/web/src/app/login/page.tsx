import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signIn, signUp } from "./actions";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string; next?: string }>;
}) {
  const { error, message, next } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>onbusinessdesk</CardTitle>
          <CardDescription>
            {next?.startsWith("/invite")
              ? "Sign in or create an account with the email address you were invited with."
              : "Sign in, or create an account to get started."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="grid gap-4">
            <input type="hidden" name="next" value={next ?? ""} />
            <div className="grid gap-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" name="email" type="email" autoComplete="email" required />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                minLength={8}
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            {message && <p className="text-sm text-muted-foreground">{message}</p>}
            <Button formAction={signIn}>Sign in</Button>
            <Button formAction={signUp} variant="outline">
              Create account
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
