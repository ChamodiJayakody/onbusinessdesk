"use server";

import {
  createWebhook,
  deleteWebhook,
  retryWebhookDelivery,
  rollWebhookSecret,
  sendTestWebhook,
  setWebhookEnabled,
  updateWebhook,
} from "@obd/application";
import { cookies } from "next/headers";
import { submit } from "@/server/action";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

const PAGE = "/dashboard/webhooks";
const str = (f: FormData, k: string) => String(f.get(k) ?? "");

/**
 * A new secret is shown once, on the next page: kept for a minute in a cookie only this page
 * reads (never in the address, which ends up in history and logs).
 */
async function showSecretOnce(id: string, secret: string) {
  (await cookies()).set("obd_whsec", `${id}:${secret}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: PAGE,
    maxAge: 60,
  });
}

const endpointFrom = (f: FormData) => ({
  url: f.get("url"),
  description: f.get("description"),
  events: f.getAll("events"),
});

export async function createWebhookAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await submit(
    async () => {
      const { id, secret } = await createWebhook(getDb(), actor, org.id, endpointFrom(formData));
      await showSecretOnce(id, secret);
      return `${PAGE}#hook-${id}`;
    },
    { ok: PAGE, error: `${PAGE}?do=new` },
  );
}

export async function updateWebhookAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = str(formData, "id");
  await submit(() => updateWebhook(getDb(), actor, org.id, id, endpointFrom(formData)), {
    ok: PAGE,
    error: `${PAGE}?edit=${id}`,
  });
}

export async function toggleWebhookAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await submit(
    () =>
      setWebhookEnabled(
        getDb(),
        actor,
        org.id,
        str(formData, "id"),
        str(formData, "enabled") === "1",
      ),
    { ok: PAGE, error: PAGE },
  );
}

export async function rollSecretAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = str(formData, "id");
  await submit(
    async () => {
      await showSecretOnce(id, await rollWebhookSecret(getDb(), actor, org.id, id));
    },
    { ok: PAGE, error: PAGE },
  );
}

export async function testWebhookAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await submit(
    async () => {
      await sendTestWebhook(getDb(), actor, org.id, str(formData, "id"));
      return `${PAGE}?message=test`;
    },
    { ok: PAGE, error: PAGE },
  );
}

export async function retryDeliveryAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await submit(() => retryWebhookDelivery(getDb(), actor, org.id, str(formData, "deliveryId")), {
    ok: PAGE,
    error: PAGE,
  });
}

export async function deleteWebhookAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await submit(() => deleteWebhook(getDb(), actor, org.id, str(formData, "id")), {
    ok: PAGE,
    error: PAGE,
  });
}
