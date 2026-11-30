import { randomUUID } from "node:crypto";
import { createDb, type Db } from "@obd/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppError } from "./errors";
import { createOrganization, getOrganizationForMember, listMyOrganizations } from "./organizations";

const url = process.env.DATABASE_URL_APP;

describe.skipIf(!url)("organizations use cases", () => {
  let db: Db;
  let close: () => Promise<void>;
  const alice = { userId: randomUUID(), email: `alice-${randomUUID()}@test.local` };
  const bob = { userId: randomUUID(), email: `bob-${randomUUID()}@test.local` };

  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 2 }));
  });
  afterAll(async () => {
    await close();
  });

  it("creates a business with the creator as Owner", async () => {
    const org = await createOrganization(db, alice, { name: "  Alice Designs  " });
    expect(org).toMatchObject({ name: "Alice Designs", roleKey: "owner" });
    const mine = await listMyOrganizations(db, alice);
    expect(mine.map((o) => o.id)).toContain(org.id);
  });

  it("lets one person own several businesses", async () => {
    await createOrganization(db, alice, { name: "Alice Second Co" });
    const mine = await listMyOrganizations(db, alice);
    expect(mine.length).toBeGreaterThanOrEqual(2);
  });

  it("rejects an invalid name", async () => {
    await expect(createOrganization(db, alice, { name: "A" })).rejects.toBeInstanceOf(AppError);
  });

  it("never returns another person's business", async () => {
    const aliceOrg = await createOrganization(db, alice, { name: "Alice Private" });
    expect(await getOrganizationForMember(db, bob, aliceOrg.id)).toBeNull();
    expect(await listMyOrganizations(db, bob)).toEqual([]);
    expect(await getOrganizationForMember(db, alice, aliceOrg.id)).not.toBeNull();
  });

  it("returns null for a malformed org id", async () => {
    expect(await getOrganizationForMember(db, alice, "not-a-uuid")).toBeNull();
  });
});
