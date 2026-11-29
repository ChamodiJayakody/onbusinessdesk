import { randomUUID } from "node:crypto";
import { createDb, organizations, withTenant, type Db } from "@obd/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppError } from "./errors";
import { acceptInvitation, inviteMember, listPendingInvitations } from "./invitations";
import { changeMemberRole, listMemberGrants, setMemberStatus, setPermissionGrant } from "./members";
import { createOrganization, listMyOrganizations, type Actor } from "./organizations";
import { getMyAccess } from "./settings";

const url = process.env.DATABASE_URL_APP;
const person = (name: string): Actor => ({
  userId: randomUUID(),
  email: `${name}-${randomUUID().slice(0, 8)}@test.local`,
});
const code = (p: Promise<unknown>) =>
  p.then(
    () => "OK",
    (e) => (e instanceof AppError ? e.code : String(e)),
  );

describe.skipIf(!url)("team management", () => {
  let db: Db;
  let close: () => Promise<void>;

  /** A business with an Owner and one person per requested role (10 seats). */
  async function team<R extends string>(...roles: R[]) {
    const owner = person("owner");
    const org = await createOrganization(db, owner, { name: `Team ${randomUUID().slice(0, 6)}` });
    await withTenant(db, { orgId: org.id, userId: owner.userId }, (tx) =>
      tx.update(organizations).set({ seatLimit: 10 }).where(eq(organizations.id, org.id)),
    );
    const people = {} as Record<R, Actor>;
    for (const roleKey of roles) {
      const p = person(roleKey);
      const { token } = await inviteMember(db, owner, org.id, { email: p.email, roleKey });
      await acceptInvitation(db, p, token);
      people[roleKey] = p;
    }
    return { orgId: org.id, owner, ...people };
  }
  const roleOf = async (orgId: string, p: Actor) => (await getMyAccess(db, p, orgId))?.roleKey;

  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  it("lets the Owner change a role, and the new access applies at once", async () => {
    const t = await team("member");
    await changeMemberRole(db, t.owner, t.orgId, t.member.userId, { roleKey: "project_manager" });
    const access = await getMyAccess(db, t.member, t.orgId);
    expect(access?.roleKey).toBe("project_manager");
    expect(access?.permissions["project.project.create"]).toBe("ALL");
  });

  it("limits who can change roles", async () => {
    const t = await team("admin", "member");
    const change = (who: Actor, target: Actor, roleKey: string) =>
      code(changeMemberRole(db, who, t.orgId, target.userId, { roleKey }));
    expect(await change(t.admin, t.member, "owner")).toBe("FORBIDDEN"); // Admin can't create an Owner
    expect(await change(t.admin, t.owner, "member")).toBe("FORBIDDEN"); // Admin can't touch an Owner
    expect(await change(t.member, t.admin, "viewer")).toBe("FORBIDDEN"); // Members can't change roles
    expect(await change(t.admin, t.member, "finance_manager")).toBe("OK");
    expect(await change(t.owner, t.member, "king")).toBe("VALIDATION");
    expect(await change(t.owner, person("stranger"), "member")).toBe("NOT_FOUND");
  });

  it("always keeps at least one Owner", async () => {
    const t = await team("admin");
    expect(
      await code(changeMemberRole(db, t.owner, t.orgId, t.owner.userId, { roleKey: "admin" })),
    ).toBe("CONFLICT");
    await changeMemberRole(db, t.owner, t.orgId, t.admin.userId, { roleKey: "owner" });
    expect(
      await code(changeMemberRole(db, t.owner, t.orgId, t.owner.userId, { roleKey: "admin" })),
    ).toBe("OK");
    expect(await roleOf(t.orgId, t.admin)).toBe("owner");
  });

  it("keeps one Owner even when two Owners demote each other at the same moment", async () => {
    const t = await team("admin");
    await changeMemberRole(db, t.owner, t.orgId, t.admin.userId, { roleKey: "owner" });
    const results = await Promise.all([
      code(changeMemberRole(db, t.owner, t.orgId, t.admin.userId, { roleKey: "member" })),
      code(changeMemberRole(db, t.admin, t.orgId, t.owner.userId, { roleKey: "member" })),
    ]);
    expect(results.filter((r) => r === "OK")).toHaveLength(1);
    const roles = [await roleOf(t.orgId, t.owner), await roleOf(t.orgId, t.admin)];
    expect(roles.filter((r) => r === "owner")).toHaveLength(1);
  });

  it("disabling removes access and frees the seat; re-enabling needs a seat", async () => {
    const t = await team("admin", "member");
    const seats = async () => (await listPendingInvitations(db, t.owner, t.orgId)).seatsUsed;
    expect(await seats()).toBe(3);

    expect(await code(setMemberStatus(db, t.owner, t.orgId, t.owner.userId, "disabled"))).toBe(
      "CONFLICT",
    ); // not yourself
    expect(await code(setMemberStatus(db, t.admin, t.orgId, t.owner.userId, "disabled"))).toBe(
      "FORBIDDEN",
    ); // Admin vs Owner
    expect(await code(setMemberStatus(db, t.member, t.orgId, t.admin.userId, "disabled"))).toBe(
      "FORBIDDEN",
    );

    await setMemberStatus(db, t.admin, t.orgId, t.member.userId, "disabled");
    expect(await getMyAccess(db, t.member, t.orgId)).toBeNull();
    expect(await listMyOrganizations(db, t.member)).toEqual([]);
    expect(await seats()).toBe(2);
    expect(
      await code(inviteMember(db, t.owner, t.orgId, { email: t.member.email, roleKey: "member" })),
    ).toBe("CONFLICT");

    await withTenant(db, { orgId: t.orgId, userId: t.owner.userId }, (tx) =>
      tx.update(organizations).set({ seatLimit: 2 }).where(eq(organizations.id, t.orgId)),
    );
    expect(await code(setMemberStatus(db, t.owner, t.orgId, t.member.userId, "active"))).toBe(
      "CONFLICT",
    ); // no seat
    await withTenant(db, { orgId: t.orgId, userId: t.owner.userId }, (tx) =>
      tx.update(organizations).set({ seatLimit: 3 }).where(eq(organizations.id, t.orgId)),
    );
    await setMemberStatus(db, t.owner, t.orgId, t.member.userId, "active");
    expect(await roleOf(t.orgId, t.member)).toBe("member");
  });

  it("lets only the Owner grant extra permissions, and only ones the role offers", async () => {
    const t = await team("admin", "finance_manager", "member");
    const cfo = "agents.run.cfo";
    const has = async (p: Actor) => Boolean((await getMyAccess(db, p, t.orgId))?.permissions[cfo]);

    expect(
      await code(setPermissionGrant(db, t.admin, t.orgId, t.finance_manager.userId, cfo, true)),
    ).toBe("FORBIDDEN");
    expect(await code(setPermissionGrant(db, t.owner, t.orgId, t.member.userId, cfo, true))).toBe(
      "VALIDATION",
    );
    expect(
      await code(
        setPermissionGrant(
          db,
          t.owner,
          t.orgId,
          t.finance_manager.userId,
          "finance.invoice.void",
          true,
        ),
      ),
    ).toBe("VALIDATION");

    expect(await has(t.finance_manager)).toBe(false);
    await setPermissionGrant(db, t.owner, t.orgId, t.finance_manager.userId, cfo, true);
    await setPermissionGrant(db, t.owner, t.orgId, t.finance_manager.userId, cfo, true); // twice is harmless
    expect(await has(t.finance_manager)).toBe(true);
    expect((await listMemberGrants(db, t.owner, t.orgId))[t.finance_manager.userId]).toEqual([cfo]);

    await setPermissionGrant(db, t.owner, t.orgId, t.finance_manager.userId, cfo, false);
    expect(await has(t.finance_manager)).toBe(false);
  });

  it("removes extra permissions when the role changes or the member is disabled", async () => {
    const t = await team("finance_manager");
    const fm = t.finance_manager;
    await setPermissionGrant(db, t.owner, t.orgId, fm.userId, "agents.run.cfo", true);
    await changeMemberRole(db, t.owner, t.orgId, fm.userId, { roleKey: "member" });
    await changeMemberRole(db, t.owner, t.orgId, fm.userId, { roleKey: "finance_manager" });
    expect((await getMyAccess(db, fm, t.orgId))?.permissions["agents.run.cfo"]).toBeUndefined();

    await setPermissionGrant(db, t.owner, t.orgId, fm.userId, "agents.run.cfo", true);
    await setMemberStatus(db, t.owner, t.orgId, fm.userId, "disabled");
    await setMemberStatus(db, t.owner, t.orgId, fm.userId, "active");
    expect((await getMyAccess(db, fm, t.orgId))?.permissions["agents.run.cfo"]).toBeUndefined();
  });
});
