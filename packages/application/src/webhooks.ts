import { createHmac, randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import {
  auditEvents,
  webhookDeliveries,
  webhookEndpoints,
  withTenant,
  type Db,
  type Tx,
} from "@obd/db";
import {
  isPrivateHost,
  isWebhookEvent,
  MAX_WEBHOOK_ENDPOINTS,
  WEBHOOK_RETRY_MINUTES,
  type WebhookEvent,
  type WebhookEventOrPing,
} from "@obd/domain";
import { and, arrayContains, asc, desc, eq, inArray, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { authorize } from "./authorization";
import { AppError } from "./errors";
import { isUuid, parseInput } from "./input";
import type { Actor } from "./organizations";

/**
 * Webhooks out.
 *  1. A change (a task added, a sale made, …) calls `emitEvent` inside its own transaction: one
 *     delivery row per endpoint that listens for it. If the change is rolled back, so is the event.
 *  2. After the page or action finishes, `deliverDue` sends what is due (the web layer runs it in
 *     the background with `after()`), and retries failures on later visits: 1, 5, 30 minutes,
 *     2 and 12 hours, then gives up.
 *  3. Every request carries `OBD-Signature: t=<unix seconds>,v1=<hex>`, the HMAC-SHA256 of
 *     "<t>.<body>" with the endpoint's secret. The receiver recomputes it and checks the time.
 */

export type WebhookEndpointRow = {
  id: string;
  url: string;
  description: string | null;
  events: WebhookEvent[];
  enabled: boolean;
  createdAt: Date;
  recent: WebhookDeliveryRow[];
};

export type WebhookDeliveryRow = {
  id: string;
  eventType: string;
  status: "pending" | "delivered" | "failed";
  attempts: number;
  lastStatusCode: number | null;
  lastError: string | null;
  createdAt: Date;
  nextAttemptAt: Date;
};

/**
 * Checks an endpoint address. Only https, and never this computer or a private network: a webhook
 * must not be a way to reach the inside of the server's own network.
 */
export function checkWebhookUrl(
  raw: string,
): { ok: true; url: string } | { ok: false; reason: string } {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return { ok: false, reason: "Enter a full address, starting with https://" };
  }
  if (u.protocol !== "https:") return { ok: false, reason: "The address must start with https://" };
  if (u.username || u.password)
    return { ok: false, reason: "Leave out a user name and password in the address" };
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (isPrivateHost(host))
    return { ok: false, reason: "That address is on a private network. Use a public address." };
  if (u.toString().length > 500) return { ok: false, reason: "That address is too long" };
  return { ok: true, url: u.toString() };
}

const RECENT = 15;
const SYSTEM_USER = "00000000-0000-0000-0000-000000000000";
const NOT_FOUND = () => new AppError("NOT_FOUND", "That webhook doesn't exist any more.");

const newSecret = () => `whsec_${randomBytes(24).toString("base64url")}`;

/** The signature header for one delivery: `t=<unix seconds>,v1=<hex HMAC-SHA256 of "t.body">`. */
export function signWebhook(secret: string, body: string, unixSeconds: number): string {
  const mac = createHmac("sha256", secret).update(`${unixSeconds}.${body}`).digest("hex");
  return `t=${unixSeconds},v1=${mac}`;
}

/* ---------- raising events ---------- */

/**
 * Queues an event for every enabled endpoint that listens for it. Call inside the transaction
 * that makes the change. Keep `data` small: ids, names, amounts, dates.
 */
export async function emitEvent(
  tx: Tx,
  orgId: string,
  type: WebhookEvent,
  data: Record<string, unknown>,
): Promise<void> {
  const endpoints = await tx
    .select({ id: webhookEndpoints.id })
    .from(webhookEndpoints)
    .where(
      and(
        eq(webhookEndpoints.orgId, orgId),
        eq(webhookEndpoints.enabled, true),
        arrayContains(webhookEndpoints.events, [type]),
      ),
    );
  if (!endpoints.length) return;
  await queue(
    tx,
    orgId,
    endpoints.map((e) => e.id),
    type,
    data,
  );
}

async function queue(
  tx: Tx,
  orgId: string,
  endpointIds: string[],
  type: WebhookEventOrPing,
  data: Record<string, unknown>,
) {
  const eventId = crypto.randomUUID();
  const payload = { id: eventId, type, createdAt: new Date().toISOString(), orgId, data };
  await tx
    .insert(webhookDeliveries)
    .values(
      endpointIds.map((endpointId) => ({ orgId, endpointId, eventId, eventType: type, payload })),
    );
}

/* ---------- managing endpoints ---------- */

const endpointInput = z.object({
  url: z.string("Enter the address").trim().min(1, "Enter the address"),
  description: z.preprocess(
    (v) => (typeof v === "string" && v.trim() ? v.trim() : null),
    z.string().max(120, "Keep the description under 120 characters").nullable(),
  ),
  events: z.preprocess(
    (v) => (Array.isArray(v) ? v : typeof v === "string" ? [v] : []),
    z.array(z.string()),
  ),
});

function parseEndpoint(input: unknown) {
  const q = parseInput(endpointInput, input);
  const url = checkWebhookUrl(q.url);
  if (!url.ok) throw new AppError("VALIDATION", url.reason);
  const events = [...new Set(q.events.filter(isWebhookEvent))];
  if (!events.length) throw new AppError("VALIDATION", "Pick at least one event to send.");
  return { url: url.url, description: q.description, events };
}

async function audit(
  tx: Tx,
  actor: Actor,
  orgId: string,
  action: string,
  id: string,
  data: object,
) {
  await tx.insert(auditEvents).values({
    orgId,
    actorType: "user",
    actorUserId: actor.userId,
    action,
    entityType: "webhook_endpoint",
    entityId: id,
    data,
  });
}

export async function listWebhooks(
  db: Db,
  actor: Actor,
  orgId: string,
): Promise<WebhookEndpointRow[]> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "integrations.webhook.manage");
    const endpoints = await tx
      .select({
        id: webhookEndpoints.id,
        url: webhookEndpoints.url,
        description: webhookEndpoints.description,
        events: webhookEndpoints.events,
        enabled: webhookEndpoints.enabled,
        createdAt: webhookEndpoints.createdAt,
      })
      .from(webhookEndpoints)
      .where(eq(webhookEndpoints.orgId, orgId))
      .orderBy(asc(webhookEndpoints.createdAt));
    if (!endpoints.length) return [];
    const recent = await tx
      .select({
        id: webhookDeliveries.id,
        endpointId: webhookDeliveries.endpointId,
        eventType: webhookDeliveries.eventType,
        status: webhookDeliveries.status,
        attempts: webhookDeliveries.attempts,
        lastStatusCode: webhookDeliveries.lastStatusCode,
        lastError: webhookDeliveries.lastError,
        createdAt: webhookDeliveries.createdAt,
        nextAttemptAt: webhookDeliveries.nextAttemptAt,
        n: sql<number>`row_number() over (partition by ${webhookDeliveries.endpointId} order by ${webhookDeliveries.createdAt} desc)`,
      })
      .from(webhookDeliveries)
      .where(eq(webhookDeliveries.orgId, orgId))
      .orderBy(desc(webhookDeliveries.createdAt))
      .limit(RECENT * endpoints.length * 2);
    return endpoints.map((e) => ({
      ...e,
      events: e.events.filter(isWebhookEvent),
      recent: recent
        .filter((d) => d.endpointId === e.id && Number(d.n) <= RECENT)
        .map(({ endpointId: _e, n: _n, ...d }) => ({
          ...d,
          status: d.status as WebhookDeliveryRow["status"],
        })),
    }));
  });
}

/** Adds an endpoint. Returns its secret, which is shown this once. */
export async function createWebhook(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
): Promise<{ id: string; secret: string }> {
  const e = parseEndpoint(input);
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "integrations.webhook.manage");
    const [n] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(webhookEndpoints)
      .where(eq(webhookEndpoints.orgId, orgId));
    if ((n?.n ?? 0) >= MAX_WEBHOOK_ENDPOINTS)
      throw new AppError(
        "VALIDATION",
        `A business can have at most ${MAX_WEBHOOK_ENDPOINTS} webhooks.`,
      );
    const secret = newSecret();
    const [row] = await tx
      .insert(webhookEndpoints)
      .values({ orgId, ...e, secret, createdBy: actor.userId })
      .returning({ id: webhookEndpoints.id });
    await audit(tx, actor, orgId, "webhook.created", row!.id, { url: e.url, events: e.events });
    return { id: row!.id, secret };
  });
}

export async function updateWebhook(
  db: Db,
  actor: Actor,
  orgId: string,
  id: string,
  input: unknown,
): Promise<void> {
  if (!isUuid(id)) throw NOT_FOUND();
  const e = parseEndpoint(input);
  await withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "integrations.webhook.manage");
    const done = await tx
      .update(webhookEndpoints)
      .set({ ...e, updatedAt: new Date() })
      .where(and(eq(webhookEndpoints.orgId, orgId), eq(webhookEndpoints.id, id)))
      .returning({ id: webhookEndpoints.id });
    if (!done.length) throw NOT_FOUND();
    await audit(tx, actor, orgId, "webhook.updated", id, { url: e.url, events: e.events });
  });
}

/** Turns an endpoint off or on. While off, nothing new is queued for it and waiting tries stop. */
export async function setWebhookEnabled(
  db: Db,
  actor: Actor,
  orgId: string,
  id: string,
  enabled: boolean,
): Promise<void> {
  if (!isUuid(id)) throw NOT_FOUND();
  await withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "integrations.webhook.manage");
    const done = await tx
      .update(webhookEndpoints)
      .set({ enabled, updatedAt: new Date() })
      .where(and(eq(webhookEndpoints.orgId, orgId), eq(webhookEndpoints.id, id)))
      .returning({ id: webhookEndpoints.id });
    if (!done.length) throw NOT_FOUND();
    if (!enabled)
      await tx
        .update(webhookDeliveries)
        .set({ status: "failed", lastError: "The webhook was turned off" })
        .where(and(eq(webhookDeliveries.endpointId, id), eq(webhookDeliveries.status, "pending")));
    await audit(tx, actor, orgId, enabled ? "webhook.enabled" : "webhook.disabled", id, {});
  });
}

export async function deleteWebhook(db: Db, actor: Actor, orgId: string, id: string) {
  if (!isUuid(id)) throw NOT_FOUND();
  await withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "integrations.webhook.manage");
    const gone = await tx
      .delete(webhookEndpoints)
      .where(and(eq(webhookEndpoints.orgId, orgId), eq(webhookEndpoints.id, id)))
      .returning({ url: webhookEndpoints.url });
    if (!gone.length) throw NOT_FOUND();
    await audit(tx, actor, orgId, "webhook.deleted", id, { url: gone[0]!.url });
  });
}

/** Makes a new secret (the old one stops working at once). Returns it, shown this once. */
export async function rollWebhookSecret(
  db: Db,
  actor: Actor,
  orgId: string,
  id: string,
): Promise<string> {
  if (!isUuid(id)) throw NOT_FOUND();
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "integrations.webhook.manage");
    const secret = newSecret();
    const done = await tx
      .update(webhookEndpoints)
      .set({ secret, updatedAt: new Date() })
      .where(and(eq(webhookEndpoints.orgId, orgId), eq(webhookEndpoints.id, id)))
      .returning({ id: webhookEndpoints.id });
    if (!done.length) throw NOT_FOUND();
    await audit(tx, actor, orgId, "webhook.secret_rolled", id, {});
    return secret;
  });
}

/** Queues a "ping" to one endpoint, sent like any other event. */
export async function sendTestWebhook(db: Db, actor: Actor, orgId: string, id: string) {
  if (!isUuid(id)) throw NOT_FOUND();
  await withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "integrations.webhook.manage");
    const [e] = await tx
      .select({ enabled: webhookEndpoints.enabled })
      .from(webhookEndpoints)
      .where(and(eq(webhookEndpoints.orgId, orgId), eq(webhookEndpoints.id, id)));
    if (!e) throw NOT_FOUND();
    if (!e.enabled) throw new AppError("VALIDATION", "Turn the webhook on first.");
    await queue(tx, orgId, [id], "ping", { message: "A test from onbusinessdesk" });
  });
}

/** Tries a failed delivery again, now. */
export async function retryWebhookDelivery(
  db: Db,
  actor: Actor,
  orgId: string,
  deliveryId: string,
): Promise<void> {
  if (!isUuid(deliveryId)) throw NOT_FOUND();
  await withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "integrations.webhook.manage");
    const done = await tx
      .update(webhookDeliveries)
      .set({ status: "pending", attempts: 0, nextAttemptAt: new Date() })
      .where(
        and(
          eq(webhookDeliveries.orgId, orgId),
          eq(webhookDeliveries.id, deliveryId),
          eq(webhookDeliveries.status, "failed"),
          sql`exists (select 1 from ${webhookEndpoints} e where e.id = ${webhookDeliveries.endpointId} and e.enabled)`,
        ),
      )
      .returning({ id: webhookDeliveries.id });
    if (!done.length) throw new AppError("VALIDATION", "That delivery can't be tried again.");
  });
}

/* ---------- sending ---------- */

export type DeliverOptions = {
  /** For tests: the HTTP call. */
  send?: (url: string, init: RequestInit) => Promise<{ status: number }>;
  /** For tests: the address check (the real one looks the name up in DNS). */
  hostIsPublic?: (host: string) => Promise<boolean | "unknown">;
  limit?: number;
};

/** true: public. false: points to a private network. "unknown": the name doesn't resolve. */
async function publicHost(host: string): Promise<boolean | "unknown"> {
  if (isPrivateHost(host)) return false;
  try {
    const addrs = await lookup(host, { all: true });
    if (!addrs.length) return "unknown";
    return addrs.every((a) => !isPrivateHost(a.address));
  } catch {
    return "unknown";
  }
}

async function defaultSend(url: string, init: RequestInit) {
  const res = await fetch(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(8000) });
  await res.body?.cancel().catch(() => undefined);
  return { status: res.status };
}

/**
 * Sends a business's due deliveries (up to `limit`). Safe to run from many places at once: each
 * delivery is claimed before it is sent. Returns how many were tried.
 */
export async function deliverDue(
  db: Db,
  orgId: string,
  opts: DeliverOptions = {},
): Promise<number> {
  const send = opts.send ?? defaultSend;
  const hostIsPublic = opts.hostIsPublic ?? publicHost;
  const ctx = { orgId, userId: SYSTEM_USER };

  // claim: push the due ones a minute ahead, so another run doesn't send them at the same time
  const claimed = await withTenant(db, ctx, async (tx) => {
    const due = await tx
      .select({
        id: webhookDeliveries.id,
        eventType: webhookDeliveries.eventType,
        payload: webhookDeliveries.payload,
        attempts: webhookDeliveries.attempts,
        url: webhookEndpoints.url,
        secret: webhookEndpoints.secret,
        enabled: webhookEndpoints.enabled,
      })
      .from(webhookDeliveries)
      .innerJoin(webhookEndpoints, eq(webhookEndpoints.id, webhookDeliveries.endpointId))
      .where(
        and(
          eq(webhookDeliveries.orgId, orgId),
          eq(webhookDeliveries.status, "pending"),
          lte(webhookDeliveries.nextAttemptAt, sql`now()`),
        ),
      )
      .orderBy(asc(webhookDeliveries.nextAttemptAt))
      .limit(opts.limit ?? 10)
      .for("update", { of: webhookDeliveries, skipLocked: true });
    if (due.length)
      await tx
        .update(webhookDeliveries)
        .set({ nextAttemptAt: sql`now() + interval '1 minute'` })
        .where(
          inArray(
            webhookDeliveries.id,
            due.map((d) => d.id),
          ),
        );
    return due;
  });

  for (const d of claimed) {
    let status: number | null = null;
    let error: string | null = null;
    if (!d.enabled) error = "The webhook was turned off";
    else {
      const host = new URL(d.url).hostname.replace(/^\[|\]$/g, "");
      const reach = await hostIsPublic(host);
      if (reach === "unknown") error = "Couldn't find that address";
      else if (!reach) error = "The address points to a private network";
      else {
        const body = JSON.stringify(d.payload);
        const t = Math.floor(Date.now() / 1000);
        try {
          status = (
            await send(d.url, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "User-Agent": "onbusinessdesk-webhooks/1",
                "OBD-Event": d.eventType,
                "OBD-Delivery": d.id,
                "OBD-Signature": signWebhook(d.secret, body, t),
              },
              body,
            })
          ).status;
          if (status < 200 || status >= 300) error = `The address answered ${status}`;
        } catch (e) {
          error =
            e instanceof Error && e.name === "TimeoutError"
              ? "No answer within 8 seconds"
              : "Couldn't reach the address";
        }
      }
    }
    const attempts = d.attempts + 1;
    const giveUp = !d.enabled || attempts > WEBHOOK_RETRY_MINUTES.length;
    await withTenant(db, ctx, (tx) =>
      tx
        .update(webhookDeliveries)
        .set(
          error === null
            ? {
                status: "delivered",
                attempts,
                lastStatusCode: status,
                lastError: null,
                deliveredAt: new Date(),
              }
            : {
                status: giveUp ? "failed" : "pending",
                attempts,
                lastStatusCode: status,
                lastError: error.slice(0, 300),
                nextAttemptAt: giveUp
                  ? new Date()
                  : new Date(Date.now() + WEBHOOK_RETRY_MINUTES[attempts - 1]! * 60_000),
              },
        )
        .where(eq(webhookDeliveries.id, d.id)),
    );
  }

  // housekeeping: keep a month of history
  if (claimed.length)
    await withTenant(db, ctx, (tx) =>
      tx
        .delete(webhookDeliveries)
        .where(
          and(
            eq(webhookDeliveries.orgId, orgId),
            sql`${webhookDeliveries.status} <> 'pending'`,
            lte(webhookDeliveries.createdAt, sql`now() - interval '30 days'`),
          ),
        ),
    );
  return claimed.length;
}
