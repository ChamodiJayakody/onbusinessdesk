import { listItems } from "@obd/application";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormError } from "@/components/form-error";
import { BackLink, PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { ItemImageForm } from "@/components/counter/item-image-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { itemImageUrl } from "@/lib/logo-url";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { updateItemAction } from "../actions";
import { ItemFields } from "../item-fields";

export default async function EditItemPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  if (!access.permissions["finance.invoice.read"]) notFound();
  const { id } = await params;
  const { error } = await searchParams;
  const list = await listItems(getDb(), actor, org.id, { includeArchived: true });
  const item = list.items.find((i) => i.id === id);
  if (!item || !list.canManage) notFound();
  return (
    <div className="grid w-full max-w-4xl gap-4">
      <BackLink href="/dashboard/finance/items" current={item.name}>
        Products & services
      </BackLink>
      <PageHeader eyebrow="Sales" title={item.name} />
      <FormError message={error} />
      <Card>
        <CardContent className="pt-6">
          <form action={updateItemAction} className="grid gap-4">
            <input type="hidden" name="id" value={item.id} />
            <ItemFields item={item} currency={list.currency} />
            <p className="text-xs text-muted-foreground">
              Changing the price only affects new lines. Quotes and invoices already written keep
              their prices.
            </p>
            <div className="flex gap-2">
              <Button type="submit">Save changes</Button>
              <Button asChild variant="outline">
                <Link href="/dashboard/finance/items">Cancel</Link>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
      {item.kind === "product" && (
        <Card>
          <CardHeader>
            <CardTitle>Picture</CardTitle>
          </CardHeader>
          <CardContent>
            <ItemImageForm itemId={item.id} current={itemImageUrl(item.id, item.imageVersion)} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
