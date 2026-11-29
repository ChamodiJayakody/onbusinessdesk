import "server-only";
import { listContacts, listProjects, type Access, type Actor } from "@obd/application";
import { getDb } from "@/server/db";

/** Clients and projects this person may put on an invoice. Clients are listed before suppliers. */
export async function invoiceOptions(actor: Actor, orgId: string, access: Access) {
  const db = getDb();
  const scope = access.permissions["finance.invoice.create"];
  const projectRequired = scope !== undefined && scope !== "ALL";
  const [contacts, projects] = await Promise.all([
    access.permissions["crm.contact.read"] ? listContacts(db, actor, orgId) : Promise.resolve([]),
    access.permissions["project.project.read"]
      ? listProjects(db, actor, orgId, { onlyMine: projectRequired })
      : Promise.resolve([]),
  ]);
  contacts.sort((a, b) => Number(a.kind === "supplier") - Number(b.kind === "supplier"));
  return { contacts, projects, projectRequired };
}
