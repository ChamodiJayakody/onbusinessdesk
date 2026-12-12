import { listInvoiceTemplates } from "@obd/application";
import { notFound } from "next/navigation";
import { BackLink, PageHeader } from "@/components/page-header";
import { TemplateForm } from "@/components/settings/template-form";
import { Card, CardContent } from "@/components/ui/card";
import { FormError } from "@/components/form-error";
import { logoUrl } from "@/lib/logo-url";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

/** A new template, starting from a copy of `?from=` (a built-in or saved template). */
export default async function NewTemplatePage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; error?: string }>;
}) {
  const { actor, org } = await requireActiveOrg();
  const { from, error } = await searchParams;
  const list = await listInvoiceTemplates(getDb(), actor, org.id);
  if (!list.canManage) notFound();
  const base = list.templates.find((t) => t.key === from) ?? list.templates[0]!;
  return (
    <div className="grid w-full max-w-5xl gap-4">
      <BackLink href="/dashboard/settings?tab=templates" current="New template">
        Invoice templates
      </BackLink>
      <PageHeader eyebrow="Settings" title="New invoice template" />
      <FormError message={error} />
      <Card>
        <CardContent className="pt-6">
          <TemplateForm
            template={{ ...base, editing: false }}
            business={org.name}
            logoUrl={logoUrl(org.id, org.logoVersion)}
            businessColour={org.primaryColor ?? "#1e3a5f"}
          />
        </CardContent>
      </Card>
    </div>
  );
}
