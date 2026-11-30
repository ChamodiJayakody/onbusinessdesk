import "server-only";
import {
  listCategories,
  listContacts,
  listProjects,
  type Access,
  type Actor,
  type EntryKind,
} from "@obd/application";
import { getDb } from "@/server/db";

/** The pick lists for an income/expense form, limited to what this person may choose. */
export async function entryOptions(
  actor: Actor,
  orgId: string,
  access: Access,
  kind: EntryKind,
  keepCategoryId?: string | null,
) {
  const db = getDb();
  const createScope = access.permissions[`finance.${kind}.create`];
  const projectRequired = createScope !== undefined && createScope !== "ALL";
  const [categories, contacts, projects] = await Promise.all([
    listCategories(db, actor, orgId, kind, { includeArchived: Boolean(keepCategoryId) }),
    access.permissions["crm.contact.read"] ? listContacts(db, actor, orgId) : Promise.resolve([]),
    access.permissions["project.project.read"]
      ? listProjects(db, actor, orgId, { onlyMine: projectRequired })
      : Promise.resolve([]),
  ]);
  return {
    // archived categories only appear when they're already on the record being edited
    categories: categories.filter((c) => !c.archived || c.id === keepCategoryId),
    contacts,
    projects,
    projectRequired,
  };
}
