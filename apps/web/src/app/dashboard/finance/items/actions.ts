"use server";

import { revalidatePath } from "next/cache";

import { createItem, setItemArchived, setItemImage, updateItem } from "@obd/application";
import { submit } from "@/server/action";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

const BASE = "/dashboard/finance/items";
const fields = (f: FormData) => ({
  kind: f.get("kind"),
  name: f.get("name"),
  description: f.get("description"),
  unit: f.get("unit"),
  unitPrice: f.get("unitPrice"),
  taxRate: f.get("taxRate"),
});

export async function createItemAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await submit(async () => void (await createItem(getDb(), actor, org.id, fields(formData))), {
    ok: BASE,
    error: `${BASE}?tab=new`,
  });
}

export async function updateItemAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  await submit(() => updateItem(getDb(), actor, org.id, id, fields(formData)), {
    ok: BASE,
    error: `${BASE}/${id}`,
  });
}

export async function archiveItemAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  const archived = formData.get("archived") === "true";
  await submit(() => setItemArchived(getDb(), actor, org.id, id, archived), {
    ok: archived ? BASE : `${BASE}?tab=archived`,
    error: BASE,
  });
}

/** Sets or removes a product's picture (empty removes it). */
export async function setItemImageAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  // a new picture: redraw the app frame too, so it changes everywhere at once
  revalidatePath("/dashboard", "layout");
  const page = `/dashboard/finance/items/${encodeURIComponent(id)}`;
  await submit(
    async () => {
      await setItemImage(getDb(), actor, org.id, id, String(formData.get("imagePng") ?? ""));
      return page;
    },
    { ok: page, error: page },
  );
}
