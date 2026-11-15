import { AppError, getContact } from "@obd/application";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { deleteContactAction, updateContactAction } from "../actions";
import { ContactFields } from "../contact-fields";

export default async function EditContactPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  const { id } = await params;
  const { error } = await searchParams;
  if (!access.permissions["crm.contact.update"]) notFound();
  const contact = await getContact(getDb(), actor, org.id, id).catch((e) => {
    if (e instanceof AppError) notFound();
    throw e;
  });

  return (
    <div className="grid max-w-3xl gap-6">
      <Link href="/dashboard/clients" className="text-sm text-muted-foreground hover:underline">
        ← Clients &amp; suppliers
      </Link>
      <FormError message={error} />
      <Card>
        <CardHeader>
          <CardTitle>Edit {contact.name}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <form action={updateContactAction} className="grid gap-4">
            <input type="hidden" name="id" value={contact.id} />
            <ContactFields contact={contact} />
            <Button type="submit" className="w-fit">
              Save
            </Button>
          </form>
          {access.permissions["crm.contact.delete"] && (
            <form action={deleteContactAction} className="border-t pt-4">
              <input type="hidden" name="id" value={contact.id} />
              <Button variant="destructive" size="sm">
                Delete contact
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
