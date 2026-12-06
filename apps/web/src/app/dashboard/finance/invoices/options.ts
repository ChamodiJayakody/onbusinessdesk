import "server-only";
import {
  getTaxSettings,
  listContacts,
  listInvoiceTemplates,
  listItems,
  listProjects,
  type Access,
  type Actor,
} from "@obd/application";
import { getDb } from "@/server/db";

/**
 * Clients, projects and saved products/services for an invoice or quote form.
 * Clients are listed before suppliers.
 */
export async function invoiceOptions(actor: Actor, orgId: string, access: Access) {
  const db = getDb();
  const scope = access.permissions["finance.invoice.create"];
  const projectRequired = scope !== undefined && scope !== "ALL";
  const [contacts, projects, items, templates, tax] = await Promise.all([
    access.permissions["crm.contact.read"] ? listContacts(db, actor, orgId) : Promise.resolve([]),
    access.permissions["project.project.read"]
      ? listProjects(db, actor, orgId, { onlyMine: projectRequired })
      : Promise.resolve([]),
    listItems(db, actor, orgId).then((r) => r.items),
    listInvoiceTemplates(db, actor, orgId),
    access.permissions["org.settings.read"]
      ? getTaxSettings(db, actor, orgId).catch(() => null)
      : Promise.resolve(null),
  ]);
  contacts.sort((a, b) => Number(a.kind === "supplier") - Number(b.kind === "supplier"));
  return {
    contacts,
    projects,
    projectRequired,
    items,
    templates: templates.templates,
    defaultTemplate: templates.defaultKey,
    // unknown (no access to settings) counts as ready: the server checks again when issuing
    vatReady: tax ? Boolean(tax.vatRegistered && tax.tin && tax.address) : true,
  };
}
