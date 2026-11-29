import { listContacts } from "@obd/application";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { createContactAction } from "./actions";
import { ContactFields } from "./contact-fields";
import { PageHeader } from "@/components/page-header";

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  if (!access.permissions["crm.contact.read"]) notFound();
  const { error } = await searchParams;
  const contacts = await listContacts(getDb(), actor, org.id);
  const canCreate = Boolean(access.permissions["crm.contact.create"]);
  const canEdit = Boolean(access.permissions["crm.contact.update"]);

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4">
      <PageHeader eyebrow="Projects & Delivery" title={"Clients & suppliers"} />
      <FormError message={error} />

      {canCreate && (
        <Card>
          <CardHeader>
            <CardTitle>Add a contact</CardTitle>
          </CardHeader>
          <CardContent>
            <form action={createContactAction} className="grid gap-4">
              <ContactFields />
              <Button type="submit" className="w-fit">
                Add contact
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Contacts</CardTitle>
        </CardHeader>
        <CardContent>
          {contacts.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {canCreate
                ? "No contacts yet. Add your first client above."
                : "No clients on your projects yet."}
            </p>
          ) : (
            <ul className="divide-y text-sm">
              {contacts.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    {c.name}
                    <span className="text-muted-foreground">
                      {" "}
                      · {c.kind === "supplier" ? "Supplier" : "Client"}
                      {c.email && ` · ${c.email}`}
                      {c.phone && ` · ${c.phone}`}
                    </span>
                  </span>
                  {canEdit && (
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/dashboard/clients/${c.id}`}>Edit</Link>
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
