/**
 * Webhooks out: when something happens in a business, onbusinessdesk sends it to another system's
 * address, signed with a secret only the two sides know.
 */

export const WEBHOOK_EVENTS = {
  "task.created": "A task is added",
  "task.completed": "A task is marked done",
  "contact.created": "A client or supplier is added",
  "payment.recorded": "A payment is recorded against an invoice",
  "sale.recorded": "A sale is made at the counter",
} as const;

export type WebhookEvent = keyof typeof WEBHOOK_EVENTS;
/** Sent by "Send a test"; every endpoint gets it whatever it listens for. */
export type WebhookEventOrPing = WebhookEvent | "ping";

export const isWebhookEvent = (v: unknown): v is WebhookEvent =>
  typeof v === "string" && Object.hasOwn(WEBHOOK_EVENTS, v);

export const MAX_WEBHOOK_ENDPOINTS = 10;

/** How long to wait before each retry after a failed delivery; then it is given up. */
export const WEBHOOK_RETRY_MINUTES = [1, 5, 30, 120, 720] as const;

/** True for this computer, private networks and other addresses a webhook must never reach. */
export function isPrivateHost(host: string): boolean {
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return true;
  if (host.endsWith(".internal") || (!host.includes(".") && !host.includes(":"))) return true;
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  if (host.includes(":")) {
    // IPv6: loopback, unspecified, unique-local (fc00::/7), link-local (fe80::/10), IPv4-mapped
    return (
      host === "::1" ||
      host === "::" ||
      /^f[cd]/.test(host) ||
      /^fe[89ab]/.test(host) ||
      host.startsWith("::ffff:")
    );
  }
  return false;
}
