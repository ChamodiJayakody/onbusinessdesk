import { AppError, getEntry } from "@obd/application";
import { notFound } from "next/navigation";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { todayIn } from "@/lib/labels";
import { formatMoney } from "@/lib/money";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { deleteEntryAction, updateEntryAction } from "../../actions";
import { EntryFields } from "../../entry-fields";
import { kindFromSegment } from "../../kinds";
import { entryOptions } from "../../options";
import { BackLink } from "@/components/page-header";
import { Attachments } from "@/components/files/attachments";

export default async function EditEntryPage({
  params,
  searchParams,
}: {
  params: Promise<{ kind: string; id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  const { kind, id } = await params;
  const k = kindFromSegment(kind);
  const { error } = await searchParams;
  const entry = await getEntry(getDb(), actor, org.id, k.kind, id).catch((e) => {
    if (e instanceof AppError) notFound();
    throw e;
  });
  if (!entry.canUpdate) notFound();
  const options = await entryOptions(actor, org.id, access, k.kind, entry.categoryId);

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4">
      <BackLink href={`/dashboard/finance/${k.segment}`}>{k.title}</BackLink>
      <FormError message={error} />
      <Card>
        <CardHeader>
          <CardTitle>Edit {k.one}</CardTitle>
          <CardDescription>
            {entry.entryDate} · {formatMoney(entry.amount, entry.currency)}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <form action={updateEntryAction} className="grid gap-4">
            <input type="hidden" name="segment" value={k.segment} />
            <input type="hidden" name="id" value={entry.id} />
            <EntryFields
              entry={entry}
              today={todayIn()}
              currency={entry.currency}
              contactLabel={k.contactLabel}
              {...options}
              projectRequired={options.projectRequired}
            />
            <Button type="submit" className="w-fit">
              Save changes
            </Button>
          </form>
          {entry.canDelete && (
            <form action={deleteEntryAction} className="border-t pt-4">
              <input type="hidden" name="segment" value={k.segment} />
              <input type="hidden" name="id" value={entry.id} />
              <Button variant="destructive" size="sm">
                Delete {k.one}
              </Button>
              <p className="mt-2 text-xs text-muted-foreground">
                The record is hidden from lists and totals. It stays in the audit history.
              </p>
            </form>
          )}
        </CardContent>
      </Card>
      <Attachments
        actor={actor}
        orgId={org.id}
        ownerType="finance_entry"
        ownerId={entry.id}
        back={`/dashboard/finance/${k.segment}/${entry.id}`}
        title="Receipts and files"
      />
    </div>
  );
}
