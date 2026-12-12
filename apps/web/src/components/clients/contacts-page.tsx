import { listContacts, type Contact } from "@obd/application";
import { ArrowRight, Mail, Phone } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createContactAction } from "@/app/dashboard/clients/actions";
import { ContactFields } from "@/app/dashboard/clients/contact-fields";
import { ClientLink } from "@/components/clients/client-link";
import { CopyButton } from "@/components/clients/inline-field";
import { FormError } from "@/components/form-error";
import { Modal } from "@/components/modal";
import { PageHeader } from "@/components/page-header";
import { ColorStrip } from "@/components/projects/color-strip";
import { EmptyState } from "@/components/section/empty-state";
import { ListToolbar, matches } from "@/components/section/list-toolbar";
import { SectionTabs, type SectionTab } from "@/components/section/section-tabs";
import { Button } from "@/components/ui/button";
import { initials } from "@/lib/initials";
import { contactLogoUrl } from "@/lib/logo-url";
import { getDb } from "@/server/db";
import { listView } from "@/server/list-view";
import { requireActiveOrg } from "@/server/session";

/** A client's or supplier's picture: their logo, else their initials on their project's colour. */
export function ContactBadge({ c, className }: { c: Contact; className?: string }) {
  const logo = contactLogoUrl(c.id, c.logoVersion);
  return logo ? (
    // eslint-disable-next-line @next/next/no-img-element -- a small private logo with a versioned URL
    <img
      src={logo}
      alt=""
      className={className ?? "size-10 shrink-0 rounded-xl border bg-white object-cover"}
    />
  ) : (
    <span
      aria-hidden
      className={
        className ??
        "flex size-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white"
      }
      style={{ backgroundColor: c.color ?? "var(--sx-ink-soft, var(--muted-foreground))" }}
    >
      {initials(c.name)}
    </span>
  );
}

/**
 * The Clients page and the Suppliers page: the same list, one kind each. New opens as a pop-up;
 * a name opens a quick look; "Open" goes to their full page.
 */
export async function ContactsPage({
  kind,
  searchParams,
}: {
  kind: "client" | "supplier";
  searchParams: Promise<{ error?: string; tab?: string; q?: string; view?: string }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  if (!access.permissions["crm.contact.read"]) notFound();
  const sp = await searchParams;
  const canCreate = Boolean(access.permissions["crm.contact.create"]);
  const adding = sp.tab === "new" && canCreate;
  const isClient = kind === "client";
  const path = isClient ? "/dashboard/clients" : "/dashboard/suppliers";
  const noun = isClient ? "client" : "supplier";
  const view = await listView(sp.view, "clients");
  const contacts = (await listContacts(getDb(), actor, org.id)).filter((c) => c.kind === kind);
  const shown = contacts.filter((c) => matches(sp.q, c.name, c.email, c.phone));
  const tabs: SectionTab[] = [
    {
      key: "list",
      label: isClient ? "All clients" : "All suppliers",
      href: path,
      count: contacts.length,
    },
    ...(canCreate
      ? [{ key: "new", label: `New ${noun}`, href: `${path}?tab=new`, create: true }]
      : []),
  ];

  return (
    <div className="grid w-full gap-4">
      <PageHeader
        eyebrow={isClient ? "Sales & CRM" : "Finance & Accounting"}
        title={isClient ? "Clients" : "Suppliers"}
      />
      <SectionTabs tabs={tabs} active={adding ? "new" : "list"} />
      {!adding && <FormError message={sp.error} />}

      {adding && (
        <Modal title={`New ${noun}`} closeHref={path}>
          <FormError message={sp.error} />
          <form action={createContactAction} className="grid gap-4">
            <input type="hidden" name="kind" value={kind} />
            <ContactFields fixedKind={kind} />
            <div className="flex gap-2">
              <Button type="submit">Add {noun}</Button>
              <Button asChild variant="outline">
                <Link href={path} scroll={false}>
                  Cancel
                </Link>
              </Button>
            </div>
          </form>
        </Modal>
      )}

      <ListToolbar list="clients" placeholder="Search by name, email or phone" view={view} />
      {shown.length === 0 ? (
        <EmptyState
          title={sp.q ? "Nothing matches your search" : `No ${noun}s yet`}
          text={
            !sp.q && !canCreate && isClient
              ? "Clients of the projects you're on appear here."
              : undefined
          }
          action={
            canCreate && !sp.q ? { label: `New ${noun}`, href: `${path}?tab=new` } : undefined
          }
        />
      ) : view === "cards" ? (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((c) => (
            <li
              key={c.id}
              className="relative grid gap-3 overflow-hidden rounded-xl border bg-card p-4 pl-5"
            >
              <ColorStrip color={c.color} className="inset-y-0 w-1.5 rounded-none" />
              <div className="flex items-center gap-3">
                <ContactBadge c={c} />
                <div className="min-w-0 flex-1">
                  <ClientLink id={c.id} className="block max-w-full truncate font-semibold">
                    {c.name}
                  </ClientLink>
                  <p className="text-xs text-muted-foreground">
                    {isClient ? "Client" : "Supplier"}
                  </p>
                </div>
                <Link
                  href={`/dashboard/clients/${c.id}`}
                  aria-label={`Open ${c.name}`}
                  className="flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
              </div>
              <div className="grid gap-0.5 text-sm text-muted-foreground">
                <span className="flex min-h-7 items-center gap-2">
                  <Mail className="size-3.5 shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{c.email ?? "—"}</span>
                  {c.email && <CopyButton value={c.email} label="email" />}
                </span>
                <span className="flex min-h-7 items-center gap-2">
                  <Phone className="size-3.5 shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{c.phone ?? "—"}</span>
                  {c.phone && <CopyButton value={c.phone} label="phone" />}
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
                  <td className="relative px-4 py-2">
                    <ColorStrip color={c.color} />
                    <span className="flex items-center gap-3">
                      <ContactBadge
                        c={c}
                        className={
                          c.logoVersion
                            ? "size-8 shrink-0 rounded-lg border bg-white object-cover"
                            : "flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white"
                        }
                      />
                      <ClientLink id={c.id} className="font-semibold">
                        {c.name}
                      </ClientLink>
                    </span>
                  </td>
                  <td className="px-4 py-2 text-muted-foreground">
                    {c.email ? (
                      <span className="flex items-center gap-1">
                        {c.email}
                        <CopyButton value={c.email} label="email" />
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-2 whitespace-nowrap text-muted-foreground tabular-nums">
                    {c.phone ? (
                      <span className="flex items-center gap-1">
                        {c.phone}
                        <CopyButton value={c.phone} label="phone" />
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="max-w-[260px] truncate px-4 py-2 text-muted-foreground">
                    {c.notes ?? "—"}
                  </td>
                  <td className="px-4 py-2 text-right">
                    <Link
                      href={`/dashboard/clients/${c.id}`}
                      className="font-semibold text-primary hover:underline"
                    >
                      Open
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
