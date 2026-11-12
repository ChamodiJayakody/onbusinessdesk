import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireActiveOrg } from "@/server/session";

export default async function DashboardPage() {
  const { org, access } = await requireActiveOrg();
  const count = Object.keys(access.permissions).length;
  return (
    <div className="grid max-w-3xl gap-6">
      <h1 className="text-2xl font-semibold">Welcome to {org.name}</h1>
      <Card>
        <CardHeader>
          <CardTitle>Your role: {org.roleKey}</CardTitle>
          <CardDescription>
            You have {count} permissions in this business. Projects, invoices and your AI team will
            appear here over the next weeks.
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
