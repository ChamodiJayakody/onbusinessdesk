import { listContacts, type Contact } from "@obd/application";
import { Mail, Phone } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClientLink } from "@/components/clients/client-link";
import { FormError } from "@/components/form-error";
import { Modal } from "@/components/modal";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/section/empty-state";
import { ListToolbar, matches } from "@/components/section/list-toolbar";
import { SectionTabs, type SectionTab } from "@/components/section/section-tabs";
import { Button } from "@/components/ui/button";
import { initials } from "@/lib/initials";
import { getDb } from "@/server/db";
import { listView } from "@/server/list-view";
import { requireActiveOrg } from "@/server/session";
import { createContactAction } from "./actions";
import { ContactFields } from "./contact-fields";

const TABS = ["clients", "suppliers", "new"] as const;
type Tab = (typeof TABS)[number];
const kindOf = (t: Tab) => (t === "suppliers" ? "supplier" : "client");

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; tab?: string; q?: string; view?: string }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  if (!access.permissions["crm.contact.read"]) notFound();
  const sp = await searchParams;
  const canCreate = Boolean(access.permissions["crm.contact.create"]);
  const canEdit = Boolean(access.permissions["crm.contact.update"]);
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : "clients";
  if (tab === "new" && !canCreate) notFound();
  const view = await listView(sp.view, "clients");
  const contacts = await listContacts(getDb(), actor, org.id);

  const href = (t: Tab) => (t === "clients" ? "/dashboard/clients" : `/dashboard/clients?tab=${t}`);
  const count = (t: Tab) => contacts.filter((c) => c.kind === kindOf(t)).length;
  const tabs: SectionTab[] = [
    { key: "clients", label: "Clients", href: href("clients"), count: count("clients") },
    { key: "suppliers", label: "Suppliers", href: href("suppliers"), count: count("suppliers") },
    ...(canCreate ? [{ key: "new", label: "New contact", href: href("new"), create: true }] : []),
  ];
  const listTab = tab === "new" ? "clients" : tab;
  const shown: Contact[] = contacts.filter(
    (c) => c.kind === kindOf(listTab) && matches(sp.q, c.name, c.email, c.phone),
  );
  const editHref = (c: Contact) => `/dashboard/clients/${c.id}`;

  return (
    <div className="grid w-full gap-4">
      <PageHeader eyebrow="Sales & CRM" title="Clients" />
      <SectionTabs tabs={tabs} active={tab} />
      {tab !== "new" && <FormError message={sp.error} />}

      {tab === "new" && (
        <Modal title="New contact" closeHref="/dashboard/clients">
          <FormError message={sp.error} />
          <form action={createContactAction} className="grid gap-4">
            <ContactFields />
            <div className="flex gap-2">
              <Button type="submit">Add contact</Button>
              <Button asChild variant="outline">
                <Link href="/dashboard/clients" scroll={false}>
                  Cancel
                </Link>
              </Button>
            </div>
          </form>
        </Modal>
      )}
      <>
        <ListToolbar list="clients" placeholder="Search by name, email or phone" view={view} />
        {shown.length === 0 ? (
          <EmptyState
            title={sp.q ? "Nothing matches your search" : `No ${listTab} yet`}
            text={
              !sp.q && !canCreate ? "Clients of the projects you're on appear here." : undefined
            }
            action={canCreate && !sp.q ? { label: "New contact", href: href("new") } : undefined}
          />
        ) : view === "cards" ? (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {shown.map((c) => (
              <li key={c.id} className="grid gap-3 rounded-lg border bg-card p-4">
                <div className="flex items-center gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-secondary text-sm font-bold text-secondary-foreground">
                    {initials(c.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <ClientLink id={c.id} className="block max-w-full truncate font-bold">
                      {c.name}
                    </ClientLink>
                    <p className="text-xs text-muted-foreground">
                      {c.kind === "supplier" ? "Supplier" : "Client"}
                    </p>
                  </div>
                  {canEdit && (
                    <Button asChild size="sm" variant="outline">
                      <Link href={editHref(c)}>Edit</Link>
                    </Button>
                  )}
                </div>
                <div className="grid gap-1 text-sm text-muted-foreground">
                  <span className="flex items-center gap-2 truncate">
                    <Mail className="size-3.5 shrink-0" aria-hidden /> {c.email ?? "—"}
                  </span>
                  <span className="flex items-center gap-2">
                    <Phone className="size-3.5 shrink-0" aria-hidden /> {c.phone ?? "—"}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="overflow-x-auto rounded-lg border bg-card">
            <table className="w-full text-sm">
              <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Name</th>
                  <th className="px-4 py-2.5 font-semibold">Email</th>
                  <th className="px-4 py-2.5 font-semibold">Phone</th>
                  <th className="px-4 py-2.5 font-semibold">Notes</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {shown.map((c) => (
                  <tr key={c.id} className="hover:bg-muted/40">
                    <td className="px-4 py-2.5 font-semibold">
                      <ClientLink id={c.id}>{c.name}</ClientLink>
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">{c.email ?? "—"}</td>
                    <td className="px-4 py-2.5 text-muted-foreground tabular-nums">
                      {c.phone ?? "—"}
                    </td>
                    <td className="max-w-[280px] truncate px-4 py-2.5 text-muted-foreground">
                      {c.notes ?? "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {canEdit && (
                        <Link
                          href={editHref(c)}
                          className="font-semibold text-primary hover:underline"
                        >
                          Edit
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </>
    </div>
  );
}
