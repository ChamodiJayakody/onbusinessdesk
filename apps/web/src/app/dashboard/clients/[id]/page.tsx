import { AppError, dealsForContact, getContact } from "@obd/application";
import { FollowUpsCard } from "@/components/sales/follow-ups-card";
import { STAGE_LABELS } from "@obd/domain";
import Link from "next/link";
import { Pencil } from "lucide-react";
import { formatMoney } from "@/lib/money";
import { notFound } from "next/navigation";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { deleteContactAction, updateContactAction } from "../actions";
import { ContactFields } from "../contact-fields";
import { BackLink } from "@/components/page-header";

export default async function ContactPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edit?: string; error?: string }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  const { id } = await params;
  const { error, edit } = await searchParams;
  if (!access.permissions["crm.contact.read"]) notFound();
  const canEdit = Boolean(access.permissions["crm.contact.update"]);
  const editing = canEdit && edit === "1";
  const contact = await getContact(getDb(), actor, org.id, id).catch((e) => {
    if (e instanceof AppError) notFound();
    throw e;
  });
  const contactDeals =
    contact.kind === "client" ? await dealsForContact(getDb(), actor, org.id, id) : [];

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4">
      <BackLink href="/dashboard/clients" current={contact.name}>
        Clients &amp; suppliers
      </BackLink>
      <FormError message={error} />
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle>{editing ? `Edit ${contact.name}` : contact.name}</CardTitle>
          {canEdit && !editing && (
            <Button asChild variant="outline" size="sm">
              <Link href={`/dashboard/clients/${contact.id}?edit=1`}>
                <Pencil className="size-3.5" aria-hidden /> Edit
              </Link>
            </Button>
          )}
        </CardHeader>
        <CardContent className="grid gap-4">
          {editing ? (
            <form action={updateContactAction} className="grid gap-4">
              <input type="hidden" name="id" value={contact.id} />
              <ContactFields contact={contact} />
              <div className="flex gap-2">
                <Button type="submit">Save</Button>
                <Button asChild variant="ghost">
                  <Link href={`/dashboard/clients/${contact.id}`}>Cancel</Link>
                </Button>
              </div>
            </form>
          ) : (
            <dl className="text-sm">
              {(
                [
                  ["Type", contact.kind === "supplier" ? "Supplier" : "Client"],
                  ["Email", contact.email],
                  ["Phone", contact.phone],
                  ["Address", contact.address],
                  ["TIN", contact.tin],
                  ["Notes", contact.notes],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 border-b py-2 last:border-0">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="text-right font-medium whitespace-pre-line">
                    {value || <span className="text-muted-foreground">—</span>}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {editing && access.permissions["crm.contact.delete"] && (
            <form action={deleteContactAction} className="border-t pt-4">
              <input type="hidden" name="id" value={contact.id} />
              <Button variant="destructive" size="sm">
                Delete contact
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
      {contact.kind === "client" && access.permissions["crm.contact.read"] && (
        <FollowUpsCard
          actor={actor}
          orgId={org.id}
          contactId={contact.id}
          back={`/dashboard/clients/${contact.id}`}
        />
      )}
      {contact.kind === "client" && access.permissions["crm.contact.read"] && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle>Deals</CardTitle>
            {access.permissions["crm.contact.create"] && (
              <Link
                href="/dashboard/sales?new=1"
                className="text-sm font-semibold text-primary hover:underline"
              >
                New deal
              </Link>
            )}
          </CardHeader>
          <CardContent>
            {contactDeals.length === 0 ? (
              <p className="text-sm text-muted-foreground">No deals with {contact.name} yet.</p>
            ) : (
              <ul className="divide-y text-sm">
                {contactDeals.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 py-2">
                    <Link
                      href={`/dashboard/sales/${d.id}`}
                      className="min-w-0 flex-1 truncate font-semibold hover:underline"
                    >
                      {d.title}
                    </Link>
                    <span className="text-muted-foreground">{STAGE_LABELS[d.stage]}</span>
                    <span className="w-32 text-right font-semibold tabular-nums">
                      {formatMoney(d.value, "")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
