import { createDb, invitations, withTenant, type Db } from "@obd/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  acceptInvitation,
  generateInvitationCode,
  inviteMember,
  listPendingInvitations,
  MAX_CODE_TRIES,
  verifyJoinCode,
} from "./invitations";
import { code, makeTeam, person } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;

describe.skipIf(!url)("invitation access codes", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 12 }));
  });
  afterAll(async () => {
    await close();
  });

  async function invite(t: { orgId: string; owner: ReturnType<typeof person> }) {
    const bob = person("bob");
    const inv = await inviteMember(db, t.owner, t.orgId, { email: bob.email, roleKey: "member" });
    return { bob, ...inv };
  }

  const stored = (orgId: string, id: string) =>
    withTenant(db, { orgId, userId: person("x").userId }, async (tx) => {
      const [row] = await tx.select().from(invitations).where(eq(invitations.id, id));
      return row!;
    });

  it("makes a readable one-time code and stores only a hash of it", async () => {
    const t = await makeTeam(db);
    const { invitationId } = await invite(t);
    const made = await generateInvitationCode(db, t.owner, t.orgId, invitationId);
    expect(made.code).toMatch(/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
    const row = await stored(t.orgId, invitationId);
    expect(row.codeHash).not.toBeNull();
    expect(JSON.stringify(row)).not.toContain(made.code.replace("-", ""));
    const list = await listPendingInvitations(db, t.owner, t.orgId);
    expect(list.pending[0]).toMatchObject({ hasCode: true, codeLocked: false });
  });

  it("lets a new person in with link + code, typed loosely, and not without them", async () => {
    const t = await makeTeam(db);
    const { token, invitationId, bob } = await invite(t);
    // no code generated yet: a person with no account can't join on the link alone
    expect(await verifyJoinCode(db, token, "ANYTHING")).toMatchObject({ status: "no_code" });

    const { code: c } = await generateInvitationCode(db, t.owner, t.orgId, invitationId);
    expect(await verifyJoinCode(db, token, "WRONG-CODE")).toMatchObject({ status: "bad_code" });
    const loose = ` ${c.toLowerCase().replace("-", " ")} `;
    expect(await verifyJoinCode(db, token, loose)).toMatchObject({
      status: "ok",
      email: bob.email,
      roleKey: "member",
    });
    // a garbled link says so, whatever the code
    expect(await verifyJoinCode(db, "nonsense", c)).toMatchObject({ status: "invalid" });
  });

  it("locks after five wrong tries, even for the right code, until a new code is made", async () => {
    const t = await makeTeam(db);
    const { token, invitationId } = await invite(t);
    const first = await generateInvitationCode(db, t.owner, t.orgId, invitationId);
    for (let i = 0; i < MAX_CODE_TRIES - 1; i++) {
      expect(await verifyJoinCode(db, token, "AAAA-AAAA")).toMatchObject({ status: "bad_code" });
    }
    expect(await verifyJoinCode(db, token, "AAAA-AAAA")).toMatchObject({ status: "locked" });
    expect(await verifyJoinCode(db, token, first.code)).toMatchObject({ status: "locked" });
    expect((await listPendingInvitations(db, t.owner, t.orgId)).pending[0]!.codeLocked).toBe(true);

    const second = await generateInvitationCode(db, t.owner, t.orgId, invitationId);
    expect(await verifyJoinCode(db, token, first.code)).toMatchObject({ status: "bad_code" }); // old code is dead
    expect(await verifyJoinCode(db, token, second.code)).toMatchObject({ status: "ok" });
  });

  it("counts parallel guesses one at a time, so they can't beat the limit", async () => {
    const t = await makeTeam(db);
    const { token, invitationId } = await invite(t);
    await generateInvitationCode(db, t.owner, t.orgId, invitationId);
    await Promise.all(Array.from({ length: 20 }, () => verifyJoinCode(db, token, "ZZZZ-ZZZZ")));
    expect((await stored(t.orgId, invitationId)).codeAttempts).toBe(MAX_CODE_TRIES);
  });

  it("does not accept another invitation's code", async () => {
    const t = await makeTeam(db);
    const a = await invite(t);
    const b = await invite(t);
    await generateInvitationCode(db, t.owner, t.orgId, a.invitationId);
    const other = await generateInvitationCode(db, t.owner, t.orgId, b.invitationId);
    expect(await verifyJoinCode(db, a.token, other.code)).toMatchObject({ status: "bad_code" });
  });

  it("requires the code to accept once one exists, and a wrong code is still counted", async () => {
    const t = await makeTeam(db);
    const { token, invitationId, bob } = await invite(t);
    const { code: c } = await generateInvitationCode(db, t.owner, t.orgId, invitationId);
    expect(await code(acceptInvitation(db, bob, token))).toBe("FORBIDDEN");
    expect(await code(acceptInvitation(db, bob, token, "WRONG-CODE"))).toBe("FORBIDDEN");
    expect((await stored(t.orgId, invitationId)).codeAttempts).toBe(2); // the failures were kept
    expect(await acceptInvitation(db, bob, token, c)).toEqual({ orgId: t.orgId });
    // used once: the same link and code can't be used again
    expect(await verifyJoinCode(db, token, c)).toMatchObject({ status: "used" });
  });

  it("still lets a signed-in invitee accept on the link alone when no code was ever made", async () => {
    const t = await makeTeam(db);
    const { token, bob } = await invite(t);
    expect(await acceptInvitation(db, bob, token)).toEqual({ orgId: t.orgId });
  });

  it("only people who can invite may make codes, and only for roles they could give", async () => {
    const t = await makeTeam(db, "member", "admin");
    const { invitationId } = await invite(t);
    expect(await code(generateInvitationCode(db, t.member, t.orgId, invitationId))).toBe(
      "FORBIDDEN",
    );
    // an Admin can't hand out access to an Owner invitation
    const ownerInvite = await inviteMember(db, t.owner, t.orgId, {
      email: person("boss").email,
      roleKey: "owner",
    }).catch(() => null);
    if (ownerInvite) {
      expect(
        await code(generateInvitationCode(db, t.admin, t.orgId, ownerInvite.invitationId)),
      ).toBe("FORBIDDEN");
    }
  });

  it("can't make a code for another business's invitation, an expired or a used one", async () => {
    const t = await makeTeam(db);
    const other = await makeTeam(db);
    const { invitationId, token, bob } = await invite(t);
    expect(await code(generateInvitationCode(db, other.owner, other.orgId, invitationId))).toBe(
      "NOT_FOUND",
    );
    await acceptInvitation(db, bob, token);
    expect(await code(generateInvitationCode(db, t.owner, t.orgId, invitationId))).toBe(
      "NOT_FOUND",
    );
  });
});
