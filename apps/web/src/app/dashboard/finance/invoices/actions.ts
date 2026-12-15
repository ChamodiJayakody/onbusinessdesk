"use server";

import {
  AppError,
  createInvoice,
  deleteInvoice,
  issueInvoice,
  recordPayment,
  reversePayment,
  updateInvoice,
  voidInvoice,
} from "@obd/application";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { todayIn } from "@/lib/labels";
import { submit } from "@/server/action";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

const BASE = "/dashboard/finance/invoices";

/** The form sends one value per line for each column, in order. */
function readInvoiceForm(f: FormData) {
  const col = (name: string) => f.getAll(name).map(String);
  const descriptions = col("lineDescription");
  const quantities = col("lineQuantity");
  const prices = col("lineUnitPrice");
  const rates = col("lineTaxRate");
  const itemIds = col("lineItemId");
  return {
    contactId: f.get("contactId"),
    projectId: f.get("projectId"),
    dueDate: f.get("dueDate"),
    supplyDate: f.get("supplyDate"),
    template: f.get("template"),
    notes: f.get("notes"),
    lines: descriptions
      .map((description, i) => ({
        description,
        quantity: quantities[i] ?? "",
        unitPrice: prices[i] ?? "",
        taxRate: rates[i] ?? "",
        itemId: itemIds[i] ?? "",
      }))
      // a completely empty row is ignored
      .filter((l) => l.description.trim() || l.quantity.trim() || l.unitPrice.trim()),
  };
}

export type InvoiceFormState = { error?: string };

/**
 * Saves a new or edited draft. On a refusal it returns the message instead of redirecting,
 * so the lines typed into the form are kept.
 */
export async function saveInvoiceAction(
  _prev: InvoiceFormState,
  formData: FormData,
): Promise<InvoiceFormState> {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  const input = readInvoiceForm(formData);
  let target: string;
  try {
    if (id) {
      await updateInvoice(getDb(), actor, org.id, id, input);
      target = `${BASE}/${id}`;
    } else {
      const created = await createInvoice(getDb(), actor, org.id, input);
      target = `${BASE}/${created.id}`;
    }
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  revalidatePath("/dashboard", "layout");
  redirect(target);
}

export async function deleteInvoiceAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  await submit(() => deleteInvoice(getDb(), actor, org.id, id), {
    ok: BASE,
    error: `${BASE}/${id}`,
  });
}

export async function issueInvoiceAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  await submit(
    async () =>
      void (await issueInvoice(getDb(), actor, org.id, id, {
        issueDate: formData.get("issueDate") || todayIn(),
      })),
    { ok: `${BASE}/${id}`, error: `${BASE}/${id}` },
  );
}

export async function voidInvoiceAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  await submit(() => voidInvoice(getDb(), actor, org.id, id, { reason: formData.get("reason") }), {
    ok: `${BASE}/${id}`,
    error: `${BASE}/${id}`,
  });
}

export async function recordPaymentAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  await submit(
    async () =>
      void (await recordPayment(getDb(), actor, org.id, id, {
        paymentDate: formData.get("paymentDate"),
        amount: formData.get("amount"),
        method: formData.get("method"),
        reference: formData.get("reference"),
      })),
    { ok: `${BASE}/${id}`, error: `${BASE}/${id}` },
  );
}

/** Used from an invoice page and from the Payments page; `back` says where to return. */
export async function reversePaymentAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const back = String(formData.get("back") ?? BASE);
  const safeBack = back.startsWith("/dashboard/finance/") ? back : BASE;
  await submit(
    () =>
      reversePayment(getDb(), actor, org.id, String(formData.get("paymentId") ?? ""), {
        reason: formData.get("reason"),
      }).then(() => undefined),
    { ok: safeBack, error: safeBack },
  );
}
