import { getPipeline, listContacts } from "@obd/application";
import { isDealStage } from "@obd/domain";
import { notFound } from "next/navigation";
import { FormError } from "@/components/form-error";
import { BackLink, PageHeader } from "@/components/page-header";
import { DealForm } from "@/components/sales/deal-form";
import { Card, CardContent } from "@/components/ui/card";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

export default async function NewDealPage({
  searchParams,
}: {
  searchParams: Promise<{ stage?: string; error?: string }>;
}) {
  const { actor, org } = await requireActiveOrg();
  const { stage, error } = await searchParams;
  const db = getDb();
  const p = await getPipeline(db, actor, org.id, { status: "open" });
  if (!p.canCreate) notFound();
  const contacts = await listContacts(db, actor, org.id);
  return (
    <div className="grid w-full max-w-3xl gap-4">
      <BackLink href="/dashboard/sales" current="New deal">
        Sales pipeline
      </BackLink>
      <PageHeader eyebrow="Sales & CRM" title="New deal" />
      <FormError message={error} />
      <Card>
        <CardContent className="pt-6">
          <DealForm
            clients={contacts
              .filter((c) => c.kind === "client")
              .map((c) => ({ id: c.id, name: c.name }))}
            people={p.people}
            meId={actor.userId}
            currency={p.currency}
            stage={stage && isDealStage(stage) ? stage : undefined}
          />
        </CardContent>
      </Card>
    </div>
  );
}
