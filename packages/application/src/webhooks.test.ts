import { createHmac } from "node:crypto";
import { createDb, type Db } from "@obd/db";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createContact } from "./contacts";
import { createProject } from "./projects";
import { createTask, setTaskStatus } from "./tasks";
import {
  checkWebhookUrl,
  createWebhook,
  deleteWebhook,
  deliverDue,
  listWebhooks,
  retryWebhookDelivery,
  rollWebhookSecret,
  sendTestWebhook,
  setWebhookEnabled,
  signWebhook,
  updateWebhook,
} from "./webhooks";
import { code, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;

type Call = { url: string; headers: Record<string, string>; body: string };

/** A pretend receiver: records calls and answers with the next status in `answers`. */
function receiver(answers: number[] = []) {
  const calls: Call[] = [];
  return {
    calls,
    opts: {
      hostIsPublic: async () => true,
      send: async (u: string, init: RequestInit) => {
        calls.push({
          url: u,
          headers: init.headers as Record<string, string>,
          body: String(init.body),
        });
        return { status: answers.shift() ?? 200 };
      },
    },
  };
}

describe("webhook addresses", () => {
  it("allows only public https addresses", () => {
    expect(checkWebhookUrl("https://hooks.example.com/obd").ok).toBe(true);
    for (const bad of [
      "http://hooks.example.com",
      "https://localhost/x",
      "https://127.0.0.1/x",
      "https://10.1.2.3/x",
      "https://192.168.1.10/x",
      "https://169.254.169.254/latest",
      "https://[::1]/x",
      "https://intranet/x",
      "https://user:pw@example.com/x",
      "not a url",
    ])
      expect(checkWebhookUrl(bad).ok, bad).toBe(false);
  });

  it("signs the time and body together", () => {
    const sig = signWebhook("whsec_test", '{"a":1}', 1700000000);
    const mac = createHmac("sha256", "whsec_test").update('1700000000.{"a":1}').digest("hex");
    expect(sig).toBe(`t=1700000000,v1=${mac}`);
  });
});

describe.skipIf(!url)("webhooks", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  it("sends signed events to the endpoints that listen for them", async () => {
    const t = await makeTeam(db, "admin", "member");
    expect(
      await code(
        createWebhook(db, t.member, t.orgId, {
          url: "https://a.example.com",
          events: ["task.created"],
        }),
      ),
    ).toBe("FORBIDDEN");
    expect(
      await code(createWebhook(db, t.owner, t.orgId, { url: "https://a.example.com", events: [] })),
    ).toBe("VALIDATION");

    const tasksHook = await createWebhook(db, t.admin, t.orgId, {
      url: "https://a.example.com/hook",
      description: "Task board",
      events: ["task.created", "task.completed", "not.an.event"],
    });
    expect(tasksHook.secret).toMatch(/^whsec_/);
    const contactsHook = await createWebhook(db, t.owner, t.orgId, {
      url: "https://b.example.com/hook",
      events: ["contact.created"],
    });

    const project = await createProject(db, t.owner, t.orgId, { name: "Shop fit-out" });
    const task = await createTask(db, t.owner, t.orgId, project.id, { title: "Order shelves" });
    await setTaskStatus(db, t.owner, t.orgId, task.id, "done");
    await createContact(db, t.owner, t.orgId, { name: "Sarasavi", kind: "supplier" });

    const r = receiver();
    expect(await deliverDue(db, t.orgId, r.opts)).toBe(3);
    expect(await deliverDue(db, t.orgId, r.opts)).toBe(0); // nothing sent twice

    const toA = r.calls.filter((c) => c.url === "https://a.example.com/hook");
    expect(toA.map((c) => c.headers["OBD-Event"]).sort()).toEqual([
      "task.completed",
      "task.created",
    ]);
    const created = toA.find((c) => c.headers["OBD-Event"] === "task.created")!;
    const body = JSON.parse(created.body);
    expect(body).toMatchObject({
      type: "task.created",
      orgId: t.orgId,
      data: { id: task.id, title: "Order shelves", projectId: project.id },
    });
    // the receiver can check the signature with the secret
    const [, ts] = /t=(\d+)/.exec(created.headers["OBD-Signature"]!)!;
    expect(created.headers["OBD-Signature"]).toBe(
      signWebhook(tasksHook.secret, created.body, Number(ts)),
    );
    const toB = r.calls.filter((c) => c.url === "https://b.example.com/hook");
    expect(toB.map((c) => JSON.parse(c.body).data.name)).toEqual(["Sarasavi"]);

    const list = await listWebhooks(db, t.owner, t.orgId);
    expect(list.map((w) => w.events)).toEqual([
      ["task.created", "task.completed"],
      ["contact.created"],
    ]);
    expect(list[0]!.recent.every((d) => d.status === "delivered")).toBe(true);
    expect(JSON.stringify(list)).not.toContain(tasksHook.secret); // never shown again

    // a new secret signs from now on
    const rolled = await rollWebhookSecret(db, t.owner, t.orgId, contactsHook.id);
    await sendTestWebhook(db, t.owner, t.orgId, contactsHook.id);
    const r2 = receiver();
    await deliverDue(db, t.orgId, r2.opts);
    const ping = r2.calls[0]!;
    expect(ping.headers["OBD-Event"]).toBe("ping");
    const [, ts2] = /t=(\d+)/.exec(ping.headers["OBD-Signature"]!)!;
    expect(ping.headers["OBD-Signature"]).toBe(signWebhook(rolled, ping.body, Number(ts2)));
  });

  it("retries failures later, then gives up; a turned-off webhook gets nothing", async () => {
    const t = await makeTeam(db);
    const hook = await createWebhook(db, t.owner, t.orgId, {
      url: "https://c.example.com/hook",
      events: ["contact.created"],
    });
    await createContact(db, t.owner, t.orgId, { name: "Vijitha Yapa", kind: "supplier" });

    const r = receiver([500]);
    await deliverDue(db, t.orgId, r.opts);
    let [d] = (await listWebhooks(db, t.owner, t.orgId))[0]!.recent;
    expect(d).toMatchObject({ status: "pending", attempts: 1, lastStatusCode: 500 });
    expect(d!.lastError).toBe("The address answered 500");
    // not due yet: the next try is a minute away
    expect(await deliverDue(db, t.orgId, r.opts)).toBe(0);

    // after the last retry it is given up; "Try again" sends it once more
    const dueNow = () =>
      db.transaction(async (tx) => {
        await tx.execute(sql`select set_config('app.org_id', ${t.orgId}, true)`);
        await tx.execute(sql`update webhook_deliveries set next_attempt_at = now()`);
      });
    for (let i = 0; i < 6; i++) {
      await dueNow();
      await deliverDue(db, t.orgId, receiver([503]).opts);
    }
    [d] = (await listWebhooks(db, t.owner, t.orgId))[0]!.recent;
    expect(d!.status).toBe("failed");
    await retryWebhookDelivery(db, t.owner, t.orgId, d!.id);
    const ok = receiver([204]);
    expect(await deliverDue(db, t.orgId, ok.opts)).toBe(1);
    [d] = (await listWebhooks(db, t.owner, t.orgId))[0]!.recent;
    expect(d!.status).toBe("delivered");

    // turned off: new events aren't queued for it
    await setWebhookEnabled(db, t.owner, t.orgId, hook.id, false);
    await createContact(db, t.owner, t.orgId, { name: "Another", kind: "client" });
    expect(await deliverDue(db, t.orgId, ok.opts)).toBe(0);
    expect(await code(sendTestWebhook(db, t.owner, t.orgId, hook.id))).toBe("VALIDATION");

    // a private address is refused when sending too
    await setWebhookEnabled(db, t.owner, t.orgId, hook.id, true);
    await updateWebhook(db, t.owner, t.orgId, hook.id, {
      url: "https://c.example.com/hook",
      events: ["contact.created"],
    });
    await sendTestWebhook(db, t.owner, t.orgId, hook.id);
    await deliverDue(db, t.orgId, { ...ok.opts, hostIsPublic: async () => false });
    [d] = (await listWebhooks(db, t.owner, t.orgId))[0]!.recent;
    expect(d!.lastError).toBe("The address points to a private network");

    await deleteWebhook(db, t.owner, t.orgId, hook.id);
    expect(await listWebhooks(db, t.owner, t.orgId)).toEqual([]);
  });
});
