"use server";

import {
  AppError,
  createContact,
  deleteContact,
  getContact,
  listProjects,
  updateContact,
  type Contact,
} from "@obd/application";
import { submit } from "@/server/action";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

const fields = (f: FormData) => ({
  kind: f.get("kind") ?? "client",
  name: f.get("name"),
  email: f.get("email"),
  phone: f.get("phone"),
  address: f.get("address"),
  tin: f.get("tin"),
  notes: f.get("notes"),
});

export async function createContactAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await submit(async () => void (await createContact(getDb(), actor, org.id, fields(formData))), {
    ok: "/dashboard/clients",
    error: "/dashboard/clients?tab=new",
  });
}

export async function updateContactAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  await submit(
    async () => void (await updateContact(getDb(), actor, org.id, id, fields(formData))),
    {
      ok: `/dashboard/clients/${id}`,
      error: `/dashboard/clients/${id}?edit=1`,
    },
  );
}

export async function deleteContactAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  await submit(() => deleteContact(getDb(), actor, org.id, id), {
    ok: "/dashboard/clients",
    error: `/dashboard/clients/${id}`,
  });
}

export type ClientCard = {
  contact: Contact;
  projects: { id: string; name: string; status: string }[];
  canEdit: boolean;
};

/** What the client pop-up shows: their details and their projects (only what this person may see). */
export async function clientCardAction(id: string): Promise<ClientCard | null> {
  const { actor, org, access } = await requireActiveOrg();
  const db = getDb();
  try {
    const contact = await getContact(db, actor, org.id, id);
    const projects = access.permissions["project.project.read"]
      ? (await listProjects(db, actor, org.id, { includeArchived: true }))
          .filter((p) => p.clientId === id)
          .map((p) => ({ id: p.id, name: p.name, status: p.status }))
      : [];
    return { contact, projects, canEdit: Boolean(access.permissions["crm.contact.update"]) };
  } catch (e) {
    if (e instanceof AppError) return null;
    throw e;
  }
}
