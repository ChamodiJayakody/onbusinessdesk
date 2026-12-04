"use server";

import {
  createCategory,
  createEntry,
  deleteEntry,
  renameCategory,
  setCategoryArchived,
  updateEntry,
} from "@obd/application";
import { submit } from "@/server/action";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { kindFromSegment } from "./kinds";

const fields = (f: FormData) => ({
  entryDate: f.get("entryDate"),
  amount: f.get("amount"),
  description: f.get("description"),
  categoryId: f.get("categoryId"),
  contactId: f.get("contactId"),
  projectId: f.get("projectId"),
  reference: f.get("reference"),
});

export async function createEntryAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const k = kindFromSegment(String(formData.get("segment") ?? ""));
  const back = `/dashboard/finance/${k.segment}${formData.get("month") ? `?month=${formData.get("month")}` : ""}`;
  await submit(
    async () => void (await createEntry(getDb(), actor, org.id, k.kind, fields(formData))),
    {
      ok: back,
      error: `/dashboard/finance/${k.segment}?tab=new`,
    },
  );
}

export async function updateEntryAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const k = kindFromSegment(String(formData.get("segment") ?? ""));
  const id = String(formData.get("id") ?? "");
  await submit(() => updateEntry(getDb(), actor, org.id, k.kind, id, fields(formData)), {
    ok: `/dashboard/finance/${k.segment}`,
    error: `/dashboard/finance/${k.segment}/${id}`,
  });
}

export async function deleteEntryAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const k = kindFromSegment(String(formData.get("segment") ?? ""));
  const id = String(formData.get("id") ?? "");
  await submit(() => deleteEntry(getDb(), actor, org.id, k.kind, id), {
    ok: `/dashboard/finance/${k.segment}`,
    error: `/dashboard/finance/${k.segment}/${id}`,
  });
}

const CATEGORIES = "/dashboard/finance/categories";

export async function createCategoryAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await submit(
    async () =>
      void (await createCategory(getDb(), actor, org.id, {
        kind: formData.get("kind"),
        name: formData.get("name"),
      })),
    { ok: CATEGORIES, error: CATEGORIES },
  );
}

export async function renameCategoryAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await submit(
    () =>
      renameCategory(
        getDb(),
        actor,
        org.id,
        String(formData.get("id") ?? ""),
        formData.get("name"),
      ),
    { ok: CATEGORIES, error: CATEGORIES },
  );
}

export async function archiveCategoryAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await submit(
    () =>
      setCategoryArchived(
        getDb(),
        actor,
        org.id,
        String(formData.get("id") ?? ""),
        formData.get("archived") === "true",
      ),
    { ok: CATEGORIES, error: CATEGORIES },
  );
}
