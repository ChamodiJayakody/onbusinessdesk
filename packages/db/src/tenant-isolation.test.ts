import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant, type Db } from "./client";
import {
  auditEvents,
  contacts,
  financeCategories,
  files,
  financeEntries,
  invoiceCounters,
  invoiceLines,
  invoicePayments,
  invoices,
  items,
  quoteLines,
  quotes,
  memberPermissionGrants,
  memberships,
  organizations,
  projectMembers,
  projects,
  taskAssignees,
  taskComments,
  tasks,
  users,
} from "./schema";

// Release gate (Blueprint §13.4): one organisation must never see or change another's data.
// Runs against a real Postgres as the restricted obd_app role. Skipped if DATABASE_URL_APP is not set.
const url = process.env.DATABASE_URL_APP;

describe.skipIf(!url)("tenant isolation (RLS)", () => {
  let db: Db;
  let close: () => Promise<void>;
  const a = { orgId: randomUUID(), userId: randomUUID() };
  const b = { orgId: randomUUID(), userId: randomUUID() };

  async function seed(t: { orgId: string; userId: string }, name: string) {
    await withTenant(db, t, async (tx) => {
      await tx.insert(users).values({ id: t.userId, email: `${t.userId}@test.local` });
      await tx.insert(organizations).values({ id: t.orgId, name });
      await tx.insert(memberships).values({ orgId: t.orgId, userId: t.userId, roleKey: "owner" });
      await tx.insert(auditEvents).values({
        orgId: t.orgId,
        actorType: "user",
        actorUserId: t.userId,
        action: "org.created",
      });
      await tx.insert(memberPermissionGrants).values({
        orgId: t.orgId,
        userId: t.userId,
        permissionKey: "agents.run.cfo",
        grantedBy: t.userId,
      });
      const [client] = await tx
        .insert(contacts)
        .values({ orgId: t.orgId, name: `${name} client`, createdBy: t.userId })
        .returning({ id: contacts.id });
      await tx.insert(items).values({
        orgId: t.orgId,
        name: `${name} item`,
        unitPriceMinor: 1000n,
        createdBy: t.userId,
      });
      const [quote] = await tx
        .insert(quotes)
        .values({
          orgId: t.orgId,
          contactId: client!.id,
          validUntil: "2026-12-31",
          currency: "LKR",
          subtotalMinor: 1000n,
          totalMinor: 1000n,
          createdBy: t.userId,
        })
        .returning({ id: quotes.id });
      await tx.insert(quoteLines).values({
        orgId: t.orgId,
        quoteId: quote!.id,
        position: 1,
        description: "Line",
        quantityHundredths: 100n,
        unitPriceMinor: 1000n,
        subtotalMinor: 1000n,
        taxMinor: 0n,
      });
      // lines go in while it's a draft; then it's sent (and locked)
      await tx
        .update(quotes)
        .set({ status: "sent", number: "QUO-0001", issueDate: "2026-12-01" })
        .where(eq(quotes.id, quote!.id));
      const [project] = await tx
        .insert(projects)
        .values({
          orgId: t.orgId,
          name: `${name} project`,
          clientId: client!.id,
          createdBy: t.userId,
        })
        .returning({ id: projects.id });
      await tx
        .insert(projectMembers)
        .values({ orgId: t.orgId, projectId: project!.id, userId: t.userId });
      const [task] = await tx
        .insert(tasks)
        .values({
          orgId: t.orgId,
          projectId: project!.id,
          number: 1,
          title: `${name} task`,
          createdBy: t.userId,
        })
        .returning({ id: tasks.id });
      await tx.insert(taskAssignees).values({ orgId: t.orgId, taskId: task!.id, userId: t.userId });
      await tx
        .insert(taskComments)
        .values({ orgId: t.orgId, taskId: task!.id, authorId: t.userId, body: "Hello" });
      const [category] = await tx
        .insert(financeCategories)
        .values({ orgId: t.orgId, kind: "expense", name: `${name} costs` })
        .returning({ id: financeCategories.id });
      await tx.insert(financeEntries).values({
        orgId: t.orgId,
        kind: "expense",
        entryDate: "2026-11-18",
        amountMinor: 1000n,
        currency: "LKR",
        categoryId: category!.id,
        description: `${name} expense`,
        createdBy: t.userId,
      });
      // one issued invoice (with its line) and one draft
      for (const issued of [true, false]) {
        const [inv] = await tx
          .insert(invoices)
          .values({
            orgId: t.orgId,
            contactId: client!.id,
            dueDate: "2026-12-18",
            currency: "LKR",
            subtotalMinor: 5000n,
            totalMinor: 5000n,
            createdBy: t.userId,
          })
          .returning({ id: invoices.id });
        await tx.insert(invoiceLines).values({
          orgId: t.orgId,
          invoiceId: inv!.id,
          position: 1,
          description: `${name} work`,
          quantityHundredths: 100n,
          unitPriceMinor: 5000n,
          subtotalMinor: 5000n,
          taxMinor: 0n,
        });
        if (issued) {
          await tx
            .update(invoices)
            .set({ status: "issued", number: "INV-0001", issueDate: "2026-11-18" })
            .where(eq(invoices.id, inv!.id));
        }
      }
      await tx.insert(invoiceCounters).values({ orgId: t.orgId, lastNumber: 1 });
      await tx.insert(files).values({
        orgId: t.orgId,
        ownerType: "project",
        ownerId: t.orgId, // any id: the row is only here to test isolation
        name: `${name}.pdf`,
        contentType: "application/pdf",
        sizeBytes: 10,
        storageKey: `org/${t.orgId}/${name}`,
        uploadedBy: t.userId,
      });
    });
  }

  beforeAll(async () => {
    ({ db, close } = createDb(url!, { max: 2 }));
    await seed(a, "Org A");
    await seed(b, "Org B");
  });

  afterAll(async () => {
    await close();
  });

  it("shows each org only its own rows", async () => {
    await withTenant(db, a, async (tx) => {
      const orgs = await tx.select().from(organizations);
      expect(orgs.map((o) => o.id)).toEqual([a.orgId]);
      const mems = await tx.select().from(memberships);
      expect(mems.every((m) => m.orgId === a.orgId)).toBe(true);
      const people = await tx.select().from(users);
      expect(people.map((u) => u.id)).toEqual([a.userId]);
      const events = await tx.select().from(auditEvents);
      expect(events.every((e) => e.orgId === a.orgId)).toBe(true);
      const grants = await tx.select().from(memberPermissionGrants);
      expect(grants.map((g) => g.orgId)).toEqual([a.orgId]);
      expect((await tx.select().from(contacts)).map((r) => r.orgId)).toEqual([a.orgId]);
      expect((await tx.select().from(items)).map((r) => r.orgId)).toEqual([a.orgId]);
      expect((await tx.select().from(quotes)).map((r) => r.orgId)).toEqual([a.orgId]);
      expect((await tx.select().from(quoteLines)).map((r) => r.orgId)).toEqual([a.orgId]);
      expect((await tx.select().from(projects)).map((r) => r.orgId)).toEqual([a.orgId]);
      expect((await tx.select().from(projectMembers)).map((r) => r.orgId)).toEqual([a.orgId]);
      expect((await tx.select().from(tasks)).map((r) => r.orgId)).toEqual([a.orgId]);
      expect((await tx.select().from(taskAssignees)).map((r) => r.orgId)).toEqual([a.orgId]);
      expect((await tx.select().from(taskComments)).map((r) => r.orgId)).toEqual([a.orgId]);
      expect((await tx.select().from(financeCategories)).map((r) => r.orgId)).toEqual([a.orgId]);
      expect((await tx.select().from(financeEntries)).map((r) => r.orgId)).toEqual([a.orgId]);
      expect((await tx.select().from(invoices)).map((r) => r.orgId)).toEqual([a.orgId, a.orgId]);
      expect((await tx.select().from(invoiceLines)).map((r) => r.orgId)).toEqual([
        a.orgId,
        a.orgId,
      ]);
      expect((await tx.select().from(invoiceCounters)).map((r) => r.orgId)).toEqual([a.orgId]);
      expect((await tx.select().from(files)).map((r) => r.orgId)).toEqual([a.orgId]);
    });
  });

  it("returns nothing when no tenant context is set", async () => {
    const orgs = await db.select().from(organizations);
    expect(orgs).toHaveLength(0);
  });

  it("refuses to write into another org", async () => {
    await expect(
      withTenant(db, a, (tx) =>
        tx.insert(auditEvents).values({ orgId: b.orgId, actorType: "user", action: "hack" }),
      ),
    ).rejects.toThrow();
  });

  it("cannot update another org's rows", async () => {
    const changed = await withTenant(db, a, (tx) =>
      tx
        .update(organizations)
        .set({ name: "Hacked" })
        .where(eq(organizations.id, b.orgId))
        .returning(),
    );
    expect(changed).toHaveLength(0);
  });

  it("never lets the app delete money records (they are only hidden)", async () => {
    await expect(
      withTenant(db, a, (tx) => tx.execute(sql`delete from finance_entries`)),
    ).rejects.toThrow();
  });

  it("locks sent quotes: no edits, no deletes, no line changes", async () => {
    const tryIt = (q: ReturnType<typeof sql>) => withTenant(db, a, (tx) => tx.execute(q));
    await expect(
      tryIt(sql`update quotes set total_minor = 1, subtotal_minor = 1`),
    ).rejects.toThrow();
    await expect(tryIt(sql`update quotes set status = 'draft', number = null`)).rejects.toThrow();
    await expect(tryIt(sql`delete from quotes`)).rejects.toThrow();
    await expect(tryIt(sql`update quote_lines set unit_price_minor = 1`)).rejects.toThrow();
    // the answer may still be recorded
    await tryIt(sql`update quotes set status = 'accepted'`);
  });

  it("locks issued invoices: no edits, no deletes, no line changes", async () => {
    const tryIt = (q: ReturnType<typeof sql>) => withTenant(db, a, (tx) => tx.execute(q));
    await expect(
      tryIt(sql`update invoices set total_minor = 1, subtotal_minor = 1 where status = 'issued'`),
    ).rejects.toThrow();
    await expect(
      tryIt(sql`update invoices set status = 'draft', number = null where status = 'issued'`),
    ).rejects.toThrow();
    await expect(tryIt(sql`delete from invoices where status = 'issued'`)).rejects.toThrow();
    // the demo-cleanup switch (migration 0030) does nothing for the app's own role
    await expect(
      withTenant(db, a, async (tx) => {
        await tx.execute(sql`select set_config('obd.deleting_org', ${a.orgId}, true)`);
        await tx.execute(sql`delete from invoices where status = 'issued'`);
      }),
    ).rejects.toThrow();
    await expect(
      tryIt(
        sql`update invoice_lines set unit_price_minor = 1 where invoice_id in (select id from invoices where status = 'issued')`,
      ),
    ).rejects.toThrow();
    await expect(
      tryIt(
        sql`delete from invoice_lines where invoice_id in (select id from invoices where status = 'issued')`,
      ),
    ).rejects.toThrow();
    // a draft can still be changed and deleted (with its lines)
    await tryIt(
      sql`update invoice_lines set description = 'Edited' where invoice_id in (select id from invoices where status = 'draft')`,
    );
    await tryIt(sql`delete from invoices where status = 'draft'`);
    // and a void invoice is final
    await tryIt(
      sql`update invoices set status = 'void', void_reason = 'test' where status = 'issued'`,
    );
    await expect(
      tryIt(sql`update invoices set status = 'issued' where status = 'void'`),
    ).rejects.toThrow();
  });

  it("lets a payment only be reversed, never edited or deleted, and keeps it in its business", async () => {
    const tryIt = (q: ReturnType<typeof sql>) => withTenant(db, b, (tx) => tx.execute(q));
    const [issued, draft] = await withTenant(db, b, (tx) =>
      Promise.all(
        ["issued", "draft"].map((status) =>
          tx
            .select()
            .from(invoices)
            .where(eq(invoices.status, status))
            .then((r) => r[0]!),
        ),
      ),
    );
    const pay = (invoiceId: string) =>
      withTenant(db, b, (tx) =>
        tx
          .insert(invoicePayments)
          .values({
            orgId: b.orgId,
            invoiceId,
            paymentDate: "2026-11-20",
            amountMinor: 1000n,
            currency: "LKR",
            method: "cash",
            recordedBy: b.userId,
          })
          .returning({ id: invoicePayments.id }),
      );
    await expect(pay(draft!.id)).rejects.toThrow(); // not issued yet
    const [p] = await pay(issued!.id);
    await expect(tryIt(sql`update invoice_payments set amount_minor = 1`)).rejects.toThrow();
    await expect(tryIt(sql`delete from invoice_payments`)).rejects.toThrow();
    await tryIt(
      sql`update invoice_payments set reversed_at = now(), reversed_by = ${b.userId}, reverse_reason = 'Bounced'`,
    );
    await expect(
      tryIt(sql`update invoice_payments set reverse_reason = 'Changed'`),
    ).rejects.toThrow();
    expect(await withTenant(db, a, (tx) => tx.select().from(invoicePayments))).toEqual([]);
    expect(p!.id).toBeTruthy();
  });

  it("never lets the app change a file record (only add or remove)", async () => {
    await expect(
      withTenant(db, a, (tx) => tx.execute(sql`update files set name = 'renamed.pdf'`)),
    ).rejects.toThrow();
  });

  it("keeps the audit log append-only", async () => {
    await expect(
      withTenant(db, a, (tx) => tx.execute(sql`update audit_events set action = 'edited'`)),
    ).rejects.toThrow();
  });

  it("does not leak context between transactions on the same connection", async () => {
    await withTenant(db, a, (tx) => tx.select().from(organizations));
    const after = await db.execute(sql`select current_setting('app.org_id', true) as org`);
    expect([null, ""]).toContain((after.rows[0] as { org: string | null }).org);
  });

  it("rolls back everything when a transaction fails, and the connection stays usable", async () => {
    const before = await withTenant(db, a, (tx) => tx.select().from(contacts));
    await expect(
      withTenant(db, a, async (tx) => {
        await tx
          .insert(contacts)
          .values({ orgId: a.orgId, name: "Rolled back", createdBy: a.userId });
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    // a database error halfway through rolls back too
    await expect(
      withTenant(db, a, async (tx) => {
        await tx
          .insert(contacts)
          .values({ orgId: a.orgId, name: "Also gone", createdBy: a.userId });
        await tx.execute(sql`select 1/0`);
      }),
    ).rejects.toThrow();
    // with only 2 connections, both have been reused: each still sees only its own tenant
    for (const ctx of [a, b, a, b]) {
      const rows = await withTenant(db, ctx, (tx) => tx.select().from(organizations));
      expect(rows.map((o) => o.id)).toEqual([ctx.orgId]);
    }
    const after = await withTenant(db, a, (tx) => tx.select().from(contacts));
    expect(after.length).toBe(before.length);
  });

  it("escapes the tenant values it sends with begin", async () => {
    await expect(
      withTenant(db, { orgId: "x', true); drop table contacts; --", userId: a.userId }, (tx) =>
        tx.select().from(organizations),
      ),
    ).rejects.toThrow();
    // still there
    const rows = await withTenant(db, a, (tx) => tx.select().from(contacts));
    expect(Array.isArray(rows)).toBe(true);
  });
});
