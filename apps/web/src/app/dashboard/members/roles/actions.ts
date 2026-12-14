"use server";

import { AppError, createCustomRole, deleteCustomRole, updateCustomRole } from "@obd/application";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

const ROLES = "/dashboard/members/roles";

/** The role form: name, description, and one "perm:<key>" field per permission ("" = off). */
function roleFrom(formData: FormData) {
  const permissions: Record<string, string> = {};
  for (const [name, value] of formData.entries())
    if (name.startsWith("perm:") && typeof value === "string" && value)
      permissions[name.slice(5)] = value;
  return {
    name: formData.get("name"),
    description: formData.get("description"),
    permissions,
  };
}

async function roleChange(run: () => Promise<string>, errorTo: string) {
  let to: string;
  try {
    to = await run();
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    to = `${errorTo}${errorTo.includes("?") ? "&" : "?"}error=${encodeURIComponent(e.message)}`;
  }
  // everyone with the role sees the change on their next page
  revalidatePath("/dashboard", "layout");
  redirect(to);
}

export async function createRoleAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const from = String(formData.get("from") ?? "");
  await roleChange(
    async () => {
      const id = await createCustomRole(getDb(), actor, org.id, roleFrom(formData));
      return `${ROLES}?role=${id}&message=saved`;
    },
    `${ROLES}?role=new${from ? `&from=${from}` : ""}`,
  );
}

export async function updateRoleAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("roleId") ?? "");
  await roleChange(async () => {
    await updateCustomRole(getDb(), actor, org.id, id, roleFrom(formData));
    return `${ROLES}?role=${id}&message=saved`;
  }, `${ROLES}?role=${id}`);
}

export async function deleteRoleAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("roleId") ?? "");
  await roleChange(async () => {
    await deleteCustomRole(getDb(), actor, org.id, id);
    return ROLES;
  }, `${ROLES}?role=${id}`);
}
