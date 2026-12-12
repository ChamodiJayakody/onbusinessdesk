import { listInvoiceTemplates } from "@obd/application";
import { notFound } from "next/navigation";
import { FormError } from "@/components/form-error";
import { BackLink, PageHeader } from "@/components/page-header";
import { TemplateForm } from "@/components/settings/template-form";
import { Card, CardContent } from "@/components/ui/card";
import { logoUrl } from "@/lib/logo-url";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

/** Change a saved template (built-in templates can only be copied). */
export default async function EditTemplatePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { actor, org } = await requireActiveOrg();
  const { id } = await params;
  const { error } = await searchParams;
  const list = await listInvoiceTemplates(getDb(), actor, org.id);
  const template = list.templates.find((t) => t.key === id && !t.builtIn);
  if (!list.canManage || !template) notFound();
  return (
    <div className="grid w-full max-w-5xl gap-4">
      <BackLink href="/dashboard/settings?tab=templates" current={template.name}>
        Invoice templates
      </BackLink>
      <PageHeader eyebrow="Settings" title={template.name} />
      <FormError message={error} />
      <Card>
        <CardContent className="pt-6">
          <TemplateForm
            template={{ ...template, editing: true }}
            business={org.name}
            logoUrl={logoUrl(org.id, org.logoVersion)}
            businessColour={org.primaryColor ?? "#1e3a5f"}
          />
        </CardContent>
      </Card>
    </div>
  );
}
