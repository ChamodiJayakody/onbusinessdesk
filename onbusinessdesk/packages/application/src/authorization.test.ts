import { randomUUID } from "node:crypto";
import { createDb, memberPermissionGrants, memberships, users, withTenant, type Db } from "@obd/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppError } from "./errors";
import { createOrganization } from "./organizations";
import { getMyAccess, renameOrganization } from "./settings";

const url = process.env.DATABASE_URL_APP;

describe.skipIf(!url)("authorization", () => {
  let db: Db;
  let close: () => Promise<void>;
  let orgId: string;
  const owner = { userId: randomUUID(), email: `owner-${randomUUID()}@test.local` };
  const member = { userId: randomUUID(), email: `member-${randomUUID()}@test.local` };
  const finance = { userId: randomUUID(), email: `finance-${randomUUID()}@test.local` };
  const outsider = { userId: randomUUID(), email: `outsider-${randomUUID()}@test.local` };

  async function addMember(person: { userId: string; email: string }, roleKey: string) {
    // the person creates their own profile (as they will when accepting an invite)
    await withTenant(db, { orgId: null, userId: person.userId }, (tx) =>
      tx.insert(users).values({ id: person.userId, email: person.email }),
    );
    await withTenant(db, { orgId, userId: owner.userId }, (tx) =>
      tx.insert(memberships).values({ orgId, userId: person.userId, roleKey }),
    );
  }

  beforeAll(async () => {
    ({ db, close } = createDb(url!, { max: 2 }));
    orgId = (await createOrganization(db, owner, { name: "Authz Test Co" })).id;
    await addMember(member, "member");
    await addMember(finance, "finance_manager");
  });
  afterAll(async () => {
    await close();
  });

  it("lets the Owner rename the business and records it", async () => {
    expect(await renameOrganization(db, owner, orgId, { name: "Authz Renamed" })).toEqual({
      name: "Authz Renamed",
    });
  });

  it("blocks a Member from renaming", async () => {
    const err = await renameOrganization(db, member, orgId, { name: "Nope" }).catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err.code).toBe("FORBIDDEN");
  });

  it("blocks someone who isn't a member at all", async () => {
    const err = await renameOrganization(db, outsider, orgId, { name: "Nope" }).catch((e) => e);
    expect(err.code).toBe("FORBIDDEN");
  });

  it("checks permission before validating input (no information leak)", async () => {
    const err = await renameOrganization(db, member, orgId, { name: "" }).catch((e) => e);
    expect(err.code).toBe("FORBIDDEN");
  });

  it("returns each person's access for the UI", async () => {
    const m = await getMyAccess(db, member, orgId);
    expect(m?.roleKey).toBe("member");
    expect(m?.permissions["org.settings.update"]).toBeUndefined();
    expect(m?.permissions["project.task.update"]).toBe("OWN");
    expect(await getMyAccess(db, outsider, orgId)).toBeNull();
  });

  it("switches on a GRANT permission only after the Owner grants it", async () => {
    expect((await getMyAccess(db, finance, orgId))?.permissions["agents.run.cfo"]).toBeUndefined();
    await withTenant(db, { orgId, userId: owner.userId }, (tx) =>
      tx.insert(memberPermissionGrants).values({
        orgId,
        userId: finance.userId,
        permissionKey: "agents.run.cfo",
        grantedBy: owner.userId,
      }),
    );
    expect((await getMyAccess(db, finance, orgId))?.permissions["agents.run.cfo"]).toBe("ALL");
  });
});
