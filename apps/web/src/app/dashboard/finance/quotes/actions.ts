"use server";

import {
  AppError,
  convertQuoteToInvoice,
  createQuote,
  decideQuote,
  deleteQuote,
  sendQuote,
  updateQuote,
} from "@obd/application";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { LinesFormState } from "@/components/finance/lines-form";
import { submit } from "@/server/action";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

const BASE = "/dashboard/finance/quotes";

function readQuoteForm(f: FormData) {
  const col = (name: string) => f.getAll(name).map(String);
  const descriptions = col("lineDescription");
  const quantities = col("lineQuantity");
  const prices = col("lineUnitPrice");
  const rates = col("lineTaxRate");
  const itemIds = col("lineItemId");
  return {
    contactId: f.get("contactId"),
    projectId: f.get("projectId"),
    validUntil: f.get("validUntil"),
    notes: f.get("notes"),
    lines: descriptions
      .map((description, i) => ({
        description,
        quantity: quantities[i] ?? "",
        unitPrice: prices[i] ?? "",
        taxRate: rates[i] ?? "",
        itemId: itemIds[i] ?? "",
      }))
      .filter((l) => l.description.trim() || l.quantity.trim() || l.unitPrice.trim()),
  };
}

/** Saves a new or edited draft quote; on a refusal the typed lines stay in the form. */
export async function saveQuoteAction(
  _prev: LinesFormState,
  formData: FormData,
): Promise<LinesFormState> {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  const input = readQuoteForm(formData);
  let target: string;
  try {
    if (id) {
      await updateQuote(getDb(), actor, org.id, id, input);
      target = `${BASE}/${id}`;
    } else {
      target = `${BASE}/${(await createQuote(getDb(), actor, org.id, input)).id}`;
    }
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  revalidatePath(BASE);
  redirect(target);
}

const idOf = (f: FormData) => String(f.get("id") ?? "");
const page = (id: string) => `${BASE}/${id}`;

export async function sendQuoteAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = idOf(formData);
  await submit(
    async () =>
      void (await sendQuote(getDb(), actor, org.id, id, { issueDate: formData.get("issueDate") })),
    {
      ok: page(id),
      error: page(id),
    },
  );
}

export async function decideQuoteAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = idOf(formData);
  await submit(() => decideQuote(getDb(), actor, org.id, id, formData.get("decision")), {
    ok: page(id),
    error: page(id),
  });
}

export async function convertQuoteAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = idOf(formData);
  await submit(
    async () =>
      `/dashboard/finance/invoices/${
        (
          await convertQuoteToInvoice(getDb(), actor, org.id, id, {
            dueDate: formData.get("dueDate"),
          })
        ).invoiceId
      }`,
    { ok: BASE, error: page(id) },
  );
}

export async function deleteQuoteAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = idOf(formData);
  await submit(() => deleteQuote(getDb(), actor, org.id, id), { ok: BASE, error: page(id) });
}
