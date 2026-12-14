import { listWebhooks, type WebhookEndpointRow } from "@obd/application";
import { MAX_WEBHOOK_ENDPOINTS, WEBHOOK_EVENTS, type WebhookEvent } from "@obd/domain";
import { KeyRound, Pencil, Plus, RotateCcw, Send, Trash2, Webhook } from "lucide-react";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CopyButton } from "@/components/clients/inline-field";
import { FormError } from "@/components/form-error";
import { Modal } from "@/components/modal";
import { PageHeader } from "@/components/page-header";
import { Notice } from "@/components/time/time-bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import {
  createWebhookAction,
  deleteWebhookAction,
  retryDeliveryAction,
  rollSecretAction,
  testWebhookAction,
  toggleWebhookAction,
  updateWebhookAction,
} from "./actions";

const PAGE = "/dashboard/webhooks";

const when = (d: Date) =>
  d.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Colombo",
  });

const VERIFY = `import crypto from "node:crypto";

// In your endpoint: read the raw body as text, before parsing it as JSON.
function isFromOnbusinessdesk(rawBody, signatureHeader, secret) {
  const parts = Object.fromEntries(signatureHeader.split(",").map((p) => p.split("=")));
  const t = Number(parts.t);
  // refuse old messages (5 minutes), so a copied one can't be sent again later
  if (!t || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const expected = crypto.createHmac("sha256", secret).update(\`\${t}.\${rawBody}\`).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(parts.v1 ?? "");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}`;

export default async function WebhooksPage({
  searchParams,
}: {
  searchParams: Promise<{ do?: string; edit?: string; error?: string; message?: string }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  if (!access.permissions["integrations.webhook.manage"]) redirect("/dashboard");
  const sp = await searchParams;
  const hooks = await listWebhooks(getDb(), actor, org.id);

  // a secret just made: shown here once (see showSecretOnce)
  const flash = (await cookies()).get("obd_whsec")?.value ?? "";
  const [secretFor, secret] = flash.includes(":") ? flash.split(/:(.+)/) : ["", ""];

  const editing = sp.edit ? hooks.find((h) => h.id === sp.edit) : undefined;
  const creating = sp.do === "new";
  const canAdd = hooks.length < MAX_WEBHOOK_ENDPOINTS;

  return (
    <div className="grid w-full max-w-[1100px] gap-4">
      <PageHeader
        eyebrow="IT & Administration"
        title="Webhooks"
        description="Send what happens here to another system, the moment it happens."
        actions={
          canAdd ? (
            <Button asChild>
              <Link href={`${PAGE}?do=new`} scroll={false}>
                <Plus aria-hidden /> Add a webhook
              </Link>
            </Button>
          ) : undefined
        }
      />
      {!creating && !editing && <FormError message={sp.error} />}
      <Notice
        message={
          sp.message === "test"
            ? "Test sent. It shows under Recent deliveries in a moment."
            : undefined
        }
      />

      {hooks.length === 0 ? (
        <section className="grid gap-5 rounded-2xl border bg-card p-6 shadow-sm md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="grid content-start gap-2">
            <Webhook className="size-7 text-primary" aria-hidden />
            <h2 className="text-lg font-bold">No webhooks yet</h2>
            <p className="text-sm text-muted-foreground">
              A webhook is an address on another system, such as your website, a spreadsheet tool or
              an automation service. When something you pick happens here, onbusinessdesk sends it
              there straight away.
            </p>
            {canAdd && (
              <Button asChild className="mt-2 w-fit">
                <Link href={`${PAGE}?do=new`} scroll={false}>
                  <Plus aria-hidden /> Add a webhook
                </Link>
              </Button>
            )}
          </div>
          <EventList />
        </section>
      ) : (
        hooks.map((h) => (
          <Endpoint key={h.id} h={h} secret={secretFor === h.id ? secret : undefined} />
        ))
      )}

      <HowToVerify />

      {(creating || editing) && (
        <Modal title={editing ? "Change webhook" : "Add a webhook"} closeHref={PAGE}>
          <FormError message={sp.error} />
          <EndpointForm h={editing} />
        </Modal>
      )}
    </div>
  );
}

function EventList() {
  return (
    <div className="rounded-xl bg-muted/50 p-4 text-sm">
      <p className="mb-2 font-semibold">What can be sent</p>
      <ul className="grid gap-1.5">
        {(Object.entries(WEBHOOK_EVENTS) as [WebhookEvent, string][]).map(([k, label]) => (
          <li key={k} className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span>{label}</span>
            <code className="text-xs text-muted-foreground">{k}</code>
          </li>
        ))}
      </ul>
    </div>
  );
}

function EndpointForm({ h }: { h?: WebhookEndpointRow }) {
  return (
    <form action={h ? updateWebhookAction : createWebhookAction} className="grid gap-4">
      {h && <input type="hidden" name="id" value={h.id} />}
      <div className="grid gap-1.5">
        <Label htmlFor="hook-url">Address</Label>
        <Input
          id="hook-url"
          name="url"
          type="url"
          required
          maxLength={500}
          defaultValue={h?.url ?? ""}
          placeholder="https://example.com/webhooks/onbusinessdesk"
          autoFocus
        />
        <p className="text-xs text-muted-foreground">
          The other system gives you this. It must start with https://.
        </p>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="hook-description">Name (optional)</Label>
        <Input
          id="hook-description"
          name="description"
          maxLength={120}
          defaultValue={h?.description ?? ""}
          placeholder="e.g. Website orders board"
        />
      </div>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">Send these events</legend>
        {(Object.entries(WEBHOOK_EVENTS) as [WebhookEvent, string][]).map(([k, label]) => (
          <label
            key={k}
            className="flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm has-[:checked]:border-primary/50 has-[:checked]:bg-primary/5"
          >
            <input
              type="checkbox"
              name="events"
              value={k}
              defaultChecked={h ? h.events.includes(k) : k === "task.created"}
              className="size-4 accent-[var(--primary)]"
            />
            <span className="flex-1">{label}</span>
            <code className="text-xs text-muted-foreground">{k}</code>
          </label>
        ))}
      </fieldset>
      <div className="flex gap-2">
        <Button type="submit">{h ? "Save" : "Add webhook"}</Button>
        <Button asChild variant="outline">
          <Link href={PAGE} scroll={false}>
            Cancel
          </Link>
        </Button>
      </div>
    </form>
  );
}

const STATUS_STYLE = {
  delivered: "bg-[#e2f5ea] text-[#13703f]",
  pending: "bg-[#fff4d6] text-[#8a5a00]",
  failed: "bg-[#ffe9ea] text-destructive",
} as const;

const STATUS_LABEL = { delivered: "Delivered", pending: "Waiting to retry", failed: "Failed" };

function Endpoint({ h, secret }: { h: WebhookEndpointRow; secret?: string }) {
  return (
    <section
      id={`hook-${h.id}`}
      className={cn(
        "overflow-hidden rounded-2xl border bg-card shadow-sm",
        !h.enabled && "opacity-80",
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-3 border-b p-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-bold">{h.description ?? "Webhook"}</h2>
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-xs font-semibold",
                h.enabled ? "bg-[#e2f5ea] text-[#13703f]" : "bg-muted text-muted-foreground",
              )}
            >
              {h.enabled ? "On" : "Off"}
            </span>
          </div>
          <p className="mt-0.5 text-sm break-all text-muted-foreground">{h.url}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {h.events.map((e) => (
              <span key={e} className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">
                {WEBHOOK_EVENTS[e]}
              </span>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {h.enabled && (
            <form action={testWebhookAction}>
              <input type="hidden" name="id" value={h.id} />
              <Button type="submit" size="sm" variant="outline">
                <Send className="size-3.5" aria-hidden /> Send a test
              </Button>
            </form>
          )}
          <Button asChild size="sm" variant="outline">
            <Link href={`${PAGE}?edit=${h.id}`} scroll={false}>
              <Pencil className="size-3.5" aria-hidden /> Change
            </Link>
          </Button>
          <form action={toggleWebhookAction}>
            <input type="hidden" name="id" value={h.id} />
            <input type="hidden" name="enabled" value={h.enabled ? "0" : "1"} />
            <Button type="submit" size="sm" variant="outline">
              {h.enabled ? "Turn off" : "Turn on"}
            </Button>
          </form>
          <Confirm
            label="New secret"
            icon={<KeyRound className="size-3.5" aria-hidden />}
            text="Make a new secret? The old one stops working at once, so update the other system straight away."
            yes="Yes, make a new one"
            action={rollSecretAction}
            id={h.id}
          />
          <Confirm
            label="Delete"
            icon={<Trash2 className="size-3.5" aria-hidden />}
            text="Delete this webhook and its history?"
            yes="Yes, delete it"
            action={deleteWebhookAction}
            id={h.id}
            danger
          />
        </div>
      </header>

      {secret && (
        <div className="grid gap-2 border-b bg-[#fff8e6] p-5 dark:bg-[#3a2f12]">
          <p className="text-sm font-semibold">
            Your signing secret. Copy it now: it won&apos;t be shown again.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="rounded-md border bg-card px-3 py-1.5 text-sm break-all">
              {secret}
            </code>
            <CopyButton value={secret} label="Copy secret" />
          </div>
          <p className="text-xs text-muted-foreground">
            Put it in the other system. It uses it to check that each message really came from here
            (see &ldquo;Checking a message&rdquo; below).
          </p>
        </div>
      )}

      <div className="p-5">
        <h3 className="mb-2 text-sm font-semibold">Recent deliveries</h3>
        {h.recent.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nothing sent yet.{h.enabled ? " Use Send a test to try it." : ""}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="stack w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="py-1.5 pr-3 font-medium">Event</th>
                  <th className="py-1.5 pr-3 font-medium">Result</th>
                  <th className="py-1.5 pr-3 font-medium">Answer</th>
                  <th className="py-1.5 pr-3 font-medium">When</th>
                  <th className="py-1.5" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {h.recent.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2 pr-3">
                      <code className="text-xs">{d.eventType}</code>
                    </td>
                    <td className="py-2 pr-3">
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap",
                          STATUS_STYLE[d.status],
                        )}
                      >
                        {STATUS_LABEL[d.status]}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-muted-foreground">
                      {d.status === "delivered"
                        ? `${d.lastStatusCode}`
                        : (d.lastError ?? "Sending…")}
                      {d.attempts > 1 && ` · ${d.attempts} tries`}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap text-muted-foreground">
                      {when(d.createdAt)}
                    </td>
                    <td className="py-2 text-right">
                      {d.status === "failed" && h.enabled && (
                        <form action={retryDeliveryAction}>
                          <input type="hidden" name="deliveryId" value={d.id} />
                          <Button type="submit" size="sm" variant="ghost">
                            <RotateCcw className="size-3.5" aria-hidden /> Try again
                          </Button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

function Confirm({
  label,
  icon,
  text,
  yes,
  action,
  id,
  danger,
}: {
  label: string;
  icon: React.ReactNode;
  text: string;
  yes: string;
  action: (f: FormData) => Promise<void>;
  id: string;
  danger?: boolean;
}) {
  return (
    <details className="relative">
      <summary
        className={cn(
          "inline-flex h-8 cursor-pointer list-none items-center gap-1.5 rounded-md border bg-card px-3 text-sm font-medium hover:bg-muted [&::-webkit-details-marker]:hidden",
          danger && "text-destructive",
        )}
      >
        {icon} {label}
      </summary>
      <form
        action={action}
        className="absolute right-0 z-10 mt-1 grid w-64 gap-2 rounded-xl border bg-card p-3 text-sm shadow-lg"
      >
        <input type="hidden" name="id" value={id} />
        <p>{text}</p>
        <Button type="submit" size="sm" variant={danger ? "destructive" : "default"}>
          {yes}
        </Button>
      </form>
    </details>
  );
}

function HowToVerify() {
  return (
    <details className="group rounded-2xl border bg-card shadow-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-5 font-bold [&::-webkit-details-marker]:hidden">
        Checking a message (for the developer of the other system)
        <span className="text-sm font-normal text-muted-foreground group-open:hidden">Show</span>
      </summary>
      <div className="grid gap-3 border-t p-5 text-sm">
        <p>
          Each message is a <b>POST</b> with a JSON body:{" "}
          <code className="text-xs">{"{ id, type, createdAt, orgId, data }"}</code>. The same{" "}
          <code className="text-xs">id</code> is never a new event, so skip one you have already
          handled.
        </p>
        <ul className="grid list-disc gap-1 pl-5">
          <li>
            <code className="text-xs">OBD-Event</code>: the event, e.g.{" "}
            <code className="text-xs">task.created</code>
          </li>
          <li>
            <code className="text-xs">OBD-Signature</code>:{" "}
            <code className="text-xs">t=&lt;unix seconds&gt;,v1=&lt;HMAC-SHA256&gt;</code> of{" "}
            <code className="text-xs">t + &quot;.&quot; + body</code>, made with your secret
          </li>
        </ul>
        <p>
          Answer with any 2xx status within 8 seconds. Anything else is tried again after 1, 5 and
          30 minutes, then 2 and 12 hours. Waiting messages are sent the next time someone uses
          onbusinessdesk.
        </p>
        <div className="grid gap-1.5">
          <div className="flex items-center justify-between">
            <span className="font-semibold">Example check (Node.js)</span>
            <CopyButton value={VERIFY} label="Copy code" />
          </div>
          <pre className="overflow-x-auto rounded-xl bg-muted p-4 text-xs leading-relaxed">
            {VERIFY}
          </pre>
        </div>
      </div>
    </details>
  );
}
