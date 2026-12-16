"use server";

import { revalidatePath } from "next/cache";

import {
  AppError,
  createContact,
  deleteContact,
  getContact,
  listProjects,
  setContactLogo,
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
  const list = formData.get("kind") === "supplier" ? "/dashboard/suppliers" : "/dashboard/clients";
  await submit(async () => void (await createContact(getDb(), actor, org.id, fields(formData))), {
    ok: list,
    error: `${list}?tab=new`,
  });
}

export async function updateContactAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  await submit(
    async () => {
      await updateContact(getDb(), actor, org.id, id, fields(formData));
      return `/dashboard/clients/${encodeURIComponent(id)}?saved=1`;
    },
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

/** Sets or removes a client's logo (a 256 × 256 PNG from the cropper; empty removes it). */
export async function setContactLogoAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  // a new picture: redraw the app frame too, so it changes everywhere at once
  revalidatePath("/dashboard", "layout");
  const page = `/dashboard/clients/${encodeURIComponent(id)}`;
  await submit(
    async () => {
      await setContactLogo(getDb(), actor, org.id, id, String(formData.get("logoPng") ?? ""));
      return `${page}?saved=1`;
    },
    { ok: page, error: `${page}?logo=1` },
  );
}

const CONTACT_FIELDS = ["name", "email", "phone", "address", "tin", "notes"] as const;

/** Changes one detail of a contact right where it's shown; the other details stay as they are. */
export async function updateContactFieldAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  const field = String(formData.get("field") ?? "");
  const page = `/dashboard/clients/${encodeURIComponent(id)}`;
  await submit(
    async () => {
      if (!(CONTACT_FIELDS as readonly string[]).includes(field))
        throw new AppError("VALIDATION", "That detail can't be changed here.");
      const c = await getContact(getDb(), actor, org.id, id);
      await updateContact(getDb(), actor, org.id, id, {
        kind: c.kind,
        name: c.name,
        email: c.email ?? "",
        phone: c.phone ?? "",
        address: c.address ?? "",
        tin: c.tin ?? "",
        notes: c.notes ?? "",
        [field]: formData.get("value") ?? "",
      });
      return `${page}?saved=1`;
    },
    { ok: page, error: page },
  );
}
