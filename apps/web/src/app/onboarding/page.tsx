import { listMyOrganizations } from "@obd/application";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getDb } from "@/server/db";
import { requireActor } from "@/server/session";
import { createOrganizationAction } from "./actions";

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const actor = await requireActor();
  const { error } = await searchParams;
  const hasBusiness = (await listMyOrganizations(getDb(), actor)).length > 0;
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>{hasBusiness ? "Create another business" : "Create your business"}</CardTitle>
          <CardDescription>Signed in as {actor.email}. You will be its Owner.</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={createOrganizationAction} className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="name">Business name</Label>
              <Input
                id="name"
                name="name"
                required
                minLength={2}
                maxLength={100}
                placeholder="e.g. Perera Designs"
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit">Create business</Button>
            {hasBusiness && (
              <Link
                href="/dashboard"
                className="text-center text-sm text-muted-foreground hover:underline"
              >
                Cancel and go back
              </Link>
            )}
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
