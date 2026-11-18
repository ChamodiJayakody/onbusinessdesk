import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant, type Db } from "./client";
import {
  auditEvents,
  contacts,
  financeCategories,
  financeEntries,
  memberPermissionGrants,
  memberships,
  organizations,
  projectMembers,
  projects,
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
      await tx.insert(tasks).values({
        orgId: t.orgId,
        projectId: project!.id,
        title: `${name} task`,
        createdBy: t.userId,
      });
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
      expect((await tx.select().from(projects)).map((r) => r.orgId)).toEqual([a.orgId]);
      expect((await tx.select().from(projectMembers)).map((r) => r.orgId)).toEqual([a.orgId]);
      expect((await tx.select().from(tasks)).map((r) => r.orgId)).toEqual([a.orgId]);
      expect((await tx.select().from(financeCategories)).map((r) => r.orgId)).toEqual([a.orgId]);
      expect((await tx.select().from(financeEntries)).map((r) => r.orgId)).toEqual([a.orgId]);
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

  it("keeps the audit log append-only", async () => {
    await expect(
      withTenant(db, a, (tx) => tx.execute(sql`update audit_events set action = 'edited'`)),
    ).rejects.toThrow();
  });

  it("does not leak context between transactions on the same connection", async () => {
    await withTenant(db, a, (tx) => tx.select().from(organizations));
    const after = await db.execute(sql`select current_setting('app.org_id', true) as org`);
    expect([null, ""]).toContain((after[0] as { org: string | null }).org);
  });
});
