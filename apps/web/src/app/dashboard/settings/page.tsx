import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requireActiveOrg } from "@/server/session";
import { renameOrganizationAction } from "./actions";
import { PageHeader } from "@/components/page-header";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string }>;
}) {
  const { org, access } = await requireActiveOrg();
  const { error, message } = await searchParams;
  const canEdit = Boolean(access.permissions["org.settings.update"]);

  return (
    <div className="mx-auto grid w-full max-w-xl gap-6">
      <PageHeader eyebrow="IT & Administration" title={"Settings"} />
      <Card>
        <CardHeader>
          <CardTitle>Business details</CardTitle>
          <CardDescription>
            {canEdit
              ? "Owners and Admins can change these."
              : "Only Owners and Admins can change these."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {canEdit ? (
            <form action={renameOrganizationAction} className="grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor="name">Business name</Label>
                <Input
                  id="name"
                  name="name"
                  defaultValue={org.name}
                  required
                  minLength={2}
                  maxLength={100}
                />
              </div>
              {error && <p className="text-sm text-destructive">{error}</p>}
              {message && <p className="text-sm text-muted-foreground">{message}</p>}
              <Button type="submit" className="w-fit">
                Save
              </Button>
            </form>
          ) : (
            <p className="text-sm">{org.name}</p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Your access</CardTitle>
          <CardDescription>Role: {access.roleKey}</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-1 font-mono text-xs">
            {Object.entries(access.permissions).map(([key, scope]) => (
              <li key={key}>
                {key} <span className="text-muted-foreground">({String(scope)})</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
