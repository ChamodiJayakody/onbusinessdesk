import { randomUUID } from "node:crypto";
import { createDb, organizations, withTenant, type Db } from "@obd/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppError } from "./errors";
import {
  acceptInvitation,
  inviteMember,
  listMembers,
  listPendingInvitations,
  previewInvitation,
  revokeInvitation,
} from "./invitations";
import { createOrganization, listMyOrganizations } from "./organizations";
import { getMyAccess } from "./settings";

const url = process.env.DATABASE_URL_APP;
const person = (name: string) => ({
  userId: randomUUID(),
  email: `${name}-${randomUUID().slice(0, 8)}@test.local`,
});
const code = (p: Promise<unknown>) =>
  p.then(
    () => "OK",
    (e) => (e instanceof AppError ? e.code : String(e)),
  );

describe.skipIf(!url)("invitations", () => {
  let db: Db;
  let close: () => Promise<void>;
  const owner = person("owner");

  async function setSeatLimit(orgId: string, n: number) {
    await withTenant(db, { orgId, userId: owner.userId }, (tx) =>
      tx.update(organizations).set({ seatLimit: n }).where(eq(organizations.id, orgId)),
    );
  }

  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  it("invites, previews and accepts: the invitee becomes a Member", async () => {
    const org = await createOrganization(db, owner, { name: "Invite Co" });
    const bob = person("bob");
    const { token } = await inviteMember(db, owner, org.id, {
      email: bob.email.toUpperCase(),
      roleKey: "member",
    });

    expect(await previewInvitation(db, bob, token)).toMatchObject({
      status: "ok",
      orgName: "Invite Co",
      roleKey: "member",
    });
    expect(await acceptInvitation(db, bob, token)).toEqual({ orgId: org.id });

    expect((await listMyOrganizations(db, bob)).map((o) => o.id)).toEqual([org.id]);
    expect((await getMyAccess(db, bob, org.id))?.roleKey).toBe("member");
    // the link can't be used twice
    expect(await code(acceptInvitation(db, bob, token))).toBe("FORBIDDEN");
  });

  it("only the invited email can accept", async () => {
    const org = await createOrganization(db, owner, { name: "Email Check Co" });
    const carol = person("carol");
    const mallory = person("mallory");
    const { token } = await inviteMember(db, owner, org.id, {
      email: carol.email,
      roleKey: "viewer",
    });
    expect((await previewInvitation(db, mallory, token)).status).toBe("wrong_email");
    expect(await code(acceptInvitation(db, mallory, token))).toBe("FORBIDDEN");
  });

  it("rejects a tampered link", async () => {
    const org = await createOrganization(db, owner, { name: "Tamper Co" });
    const dan = person("dan");
    const { token } = await inviteMember(db, owner, org.id, {
      email: dan.email,
      roleKey: "member",
    });
    const bad = token.slice(0, -2) + (token.endsWith("AA") ? "BB" : "AA");
    expect((await previewInvitation(db, dan, bad)).status).toBe("invalid");
    expect((await previewInvitation(db, dan, "garbage")).status).toBe("invalid");
  });

  it("enforces who may invite and which roles", async () => {
    const org = await createOrganization(db, owner, { name: "Roles Co" });
    await setSeatLimit(org.id, 10);
    const admin = person("admin");
    const member = person("member");
    await acceptInvitation(
      db,
      admin,
      (await inviteMember(db, owner, org.id, { email: admin.email, roleKey: "admin" })).token,
    );
    await acceptInvitation(
      db,
      member,
      (await inviteMember(db, owner, org.id, { email: member.email, roleKey: "member" })).token,
    );

    expect(
      await code(inviteMember(db, admin, org.id, { email: "x@test.local", roleKey: "owner" })),
    ).toBe("FORBIDDEN");
    expect(
      await code(
        inviteMember(db, admin, org.id, { email: "y@test.local", roleKey: "finance_manager" }),
      ),
    ).toBe("OK");
    expect(
      await code(inviteMember(db, member, org.id, { email: "z@test.local", roleKey: "viewer" })),
    ).toBe("FORBIDDEN");
    expect(
      await code(inviteMember(db, owner, org.id, { email: member.email, roleKey: "viewer" })),
    ).toBe("CONFLICT");
    expect(
      await code(inviteMember(db, owner, org.id, { email: "not-an-email", roleKey: "viewer" })),
    ).toBe("VALIDATION");

    // Members only see themselves (PROJ scope, no projects yet); the Owner sees everyone
    expect((await listMembers(db, member, org.id)).map((m) => m.userId)).toEqual([member.userId]);
    expect((await listMembers(db, owner, org.id)).length).toBe(3);
  });

  it("counts pending invitations as seats and frees them on revoke", async () => {
    const org = await createOrganization(db, owner, { name: "Seats Co" }); // Starter: 3 seats, owner uses 1
    const first = await inviteMember(db, owner, org.id, {
      email: "s1@test.local",
      roleKey: "member",
    });
    await inviteMember(db, owner, org.id, { email: "s2@test.local", roleKey: "member" });
    expect(
      await code(inviteMember(db, owner, org.id, { email: "s3@test.local", roleKey: "member" })),
    ).toBe("CONFLICT");

    const before = await listPendingInvitations(db, owner, org.id);
    expect({
      used: before.seatsUsed,
      limit: before.seatLimit,
      pending: before.pending.length,
    }).toEqual({ used: 3, limit: 3, pending: 2 });

    await revokeInvitation(db, owner, org.id, first.invitationId);
    expect(
      await code(inviteMember(db, owner, org.id, { email: "s3@test.local", roleKey: "member" })),
    ).toBe("OK");
    expect((await previewInvitation(db, person("s1"), first.token)).status).not.toBe("ok");
  });

  it("never gives away the last seat twice, even at the same moment", async () => {
    const org = await createOrganization(db, owner, { name: "Race Co" });
    await setSeatLimit(org.id, 2); // owner + exactly one more
    const results = await Promise.all([
      code(inviteMember(db, owner, org.id, { email: "race1@test.local", roleKey: "member" })),
      code(inviteMember(db, owner, org.id, { email: "race2@test.local", roleKey: "member" })),
    ]);
    expect(results.sort()).toEqual(["CONFLICT", "OK"]);
  });
});
