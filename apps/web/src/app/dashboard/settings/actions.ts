"use server";

import {
  AppError,
  updateDepartment,
  deleteInvoiceTemplate,
  renameOrganization,
  saveInvoiceTemplate,
  setDefaultInvoiceTemplate,
  updateBranding,
  updateTaxSettings,
  updateOffering,
  updateTimeBilling,
} from "@obd/application";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

export async function renameOrganizationAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  try {
    // The use case checks org.settings.update itself. Never rely on the hidden form alone.
    await renameOrganization(getDb(), actor, org.id, { name: formData.get("name") });
  } catch (e) {
    if (e instanceof AppError)
      redirect(`/dashboard/settings?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard/settings?message=Saved");
}

async function brandingChange(input: Record<string, unknown>, tab: string) {
  const { actor, org } = await requireActiveOrg();
  try {
    await updateBranding(getDb(), actor, org.id, input);
  } catch (e) {
    if (e instanceof AppError)
      redirect(`/dashboard/settings?tab=${tab}&error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  revalidatePath("/dashboard", "layout");
  redirect(`/dashboard/settings?tab=${tab}&message=Saved`);
}

export async function updateBrandAction(formData: FormData) {
  const mode = String(formData.get("logoMode") ?? "keep");
  await brandingChange(
    {
      primaryColor: formData.get("primaryColor"),
      secondaryColor: formData.get("secondaryColor"),
      ...(mode === "replace" ? { logoPng: formData.get("logoPng") } : {}),
      ...(mode === "remove" ? { logoPng: null } : {}),
    },
    "brand",
  );
}

/** One department: its name, its manager and whether it is on. Switching off only hides pages. */
export async function updateDepartmentAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  try {
    await updateDepartment(getDb(), actor, org.id, String(formData.get("key") ?? ""), {
      name: formData.get("name"),
      managerUserId: formData.get("managerUserId"),
      active: formData.get("active"),
    });
  } catch (e) {
    if (e instanceof AppError)
      redirect(`/dashboard/settings?tab=departments&error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  revalidatePath("/dashboard", "layout");
  redirect(`/dashboard/settings?tab=departments&message=Saved`);
}

/** Settings → Tax: VAT registration, TIN, address, phone and the invoice series code. */
export async function updateTaxAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  try {
    await updateTaxSettings(getDb(), actor, org.id, {
      vatRegistered: formData.get("vatRegistered"),
      tin: formData.get("tin"),
      address: formData.get("address"),
      phone: formData.get("phone"),
      invoiceSeriesCode: formData.get("invoiceSeriesCode"),
    });
  } catch (e) {
    if (e instanceof AppError)
      redirect(`/dashboard/settings?tab=tax&error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard/settings?tab=tax&message=Saved");
}

const TEMPLATES = "/dashboard/settings?tab=templates";
const fail = (base: string, e: unknown): never => {
  if (e instanceof AppError)
    redirect(`${base}${base.includes("?") ? "&" : "?"}error=${encodeURIComponent(e.message)}`);
  throw e;
};

export async function setDefaultTemplateAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  try {
    await setDefaultInvoiceTemplate(getDb(), actor, org.id, String(formData.get("key") ?? ""));
  } catch (e) {
    fail(TEMPLATES, e);
  }
  revalidatePath("/dashboard", "layout");
  redirect(`${TEMPLATES}&message=Default template changed`);
}

export async function deleteTemplateAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  try {
    await deleteInvoiceTemplate(getDb(), actor, org.id, String(formData.get("id") ?? ""));
  } catch (e) {
    fail(TEMPLATES, e);
  }
  revalidatePath("/dashboard", "layout");
  redirect(`${TEMPLATES}&message=Template deleted`);
}

export async function saveTemplateAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "") || null;
  const back = id ? `/dashboard/settings/templates/${id}` : "/dashboard/settings/templates/new";
  const input = {
    name: formData.get("name"),
    kind: formData.get("kind"),
    title: formData.get("title"),
    accentColor: formData.get("accentColor"),
    showLogo: formData.get("showLogo"),
    showAmountInWords: formData.get("showAmountInWords"),
    defaultNotes: formData.get("defaultNotes"),
    footer: formData.get("footer"),
  };
  try {
    await saveInvoiceTemplate(getDb(), actor, org.id, id, input);
  } catch (e) {
    fail(back, e);
  }
  revalidatePath("/dashboard", "layout");
  redirect(`${TEMPLATES}&message=Template saved`);
}

/** Settings → Time tracking: fixed price or by the hour. */
export async function updateTimeBillingAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  try {
    await updateTimeBilling(getDb(), actor, org.id, { timeBilling: formData.get("timeBilling") });
  } catch (e) {
    if (e instanceof AppError)
      redirect(`/dashboard/settings?tab=time&error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard/settings?tab=time&message=Saved");
}

/** Settings → Departments: what the business sells (services, products or both). */
export async function updateOfferingAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  try {
    await updateOffering(getDb(), actor, org.id, { offering: formData.get("offering") });
  } catch (e) {
    if (e instanceof AppError)
      redirect(`/dashboard/settings?tab=departments&error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard/settings?tab=departments&message=Saved");
}
