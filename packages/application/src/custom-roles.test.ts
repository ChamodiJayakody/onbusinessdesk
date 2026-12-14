import { createDb, type Db } from "@obd/db";
import { roleChoiceOf } from "@obd/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getAccess } from "./authorization";
import { withTenant } from "@obd/db";
import {
  createCustomRole,
  deleteCustomRole,
  listCustomRoles,
  updateCustomRole,
} from "./custom-roles";
import { acceptInvitation, inviteMember, listMembers, previewInvitation } from "./invitations";
import { changeMemberRole, setMemberStatus, setPermissionGrant } from "./members";
import { code, makeTeam, person } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;

const cashier = {
  name: "Cashier",
  description: "Sells at the counter and sees stock",
  permissions: {
    "sales.sale.record": "ALL",
    "logistics.stock.read": "ALL",
    "org.ownership.transfer": "ALL", // never allowed: dropped
  },
};

describe.skipIf(!url)("custom roles", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  const access = (actor: { userId: string; email: string }, orgId: string) =>
    withTenant(db, { orgId, userId: actor.userId }, (tx) => getAccess(tx, actor, orgId));

  it("lets the Owner make a role and give it to someone", async () => {
    const t = await makeTeam(db, "admin", "member");

    // only an Owner makes roles; names must be new and not a built-in role's
    expect(await code(createCustomRole(db, t.admin, t.orgId, cashier))).toBe("FORBIDDEN");
    expect(await code(createCustomRole(db, t.owner, t.orgId, { ...cashier, name: "Admin" }))).toBe(
      "VALIDATION",
    );
    expect(
      await code(createCustomRole(db, t.owner, t.orgId, { name: "Empty", permissions: {} })),
    ).toBe("VALIDATION");
    const id = await createCustomRole(db, t.owner, t.orgId, cashier);
    expect(
      await code(createCustomRole(db, t.owner, t.orgId, { ...cashier, name: "cashier" })),
    ).toBe("VALIDATION");
    const [role] = await listCustomRoles(db, t.member, t.orgId);
    expect(role).toMatchObject({ name: "Cashier", people: 0 });
    expect(role!.permissions).toEqual({
      "sales.sale.record": "ALL",
      "logistics.stock.read": "ALL",
    });

    // the member becomes a Cashier: those permissions instead of a Member's
    await changeMemberRole(db, t.owner, t.orgId, t.member.userId, { roleKey: roleChoiceOf(id) });
    expect((await listCustomRoles(db, t.owner, t.orgId))[0]!.people).toBe(1);
    const a = (await access(t.member, t.orgId))!;
    expect(a.customRole).toEqual({ id, name: "Cashier" });
    expect(a.roleKey).toBe("member");
    expect(a.permissions["sales.sale.record"]).toBe("ALL");
    expect(a.permissions["project.task.read"]).toBeUndefined();
    const row = (await listMembers(db, t.owner, t.orgId)).find(
      (m) => m.userId === t.member.userId,
    )!;
    expect(row).toMatchObject({ roleKey: "member", roleName: "Cashier", customRoleId: id });

    // per-person extras don't apply to a custom role
    expect(
      await code(
        setPermissionGrant(db, t.owner, t.orgId, t.member.userId, "hr.staff.manage", true),
      ),
    ).toBe("VALIDATION");

    // changing the role changes what everyone with it can do, at once
    await updateCustomRole(db, t.owner, t.orgId, id, {
      ...cashier,
      permissions: { ...cashier.permissions, "crm.contact.read": "ALL" },
    });
    expect((await access(t.member, t.orgId))!.permissions["crm.contact.read"]).toBe("ALL");

    // a role in use can't be deleted
    expect(await code(deleteCustomRole(db, t.owner, t.orgId, id))).toBe("CONFLICT");
    await changeMemberRole(db, t.owner, t.orgId, t.member.userId, { roleKey: "member" });
    expect((await access(t.member, t.orgId))!.customRole).toBeNull();
    expect((await access(t.member, t.orgId))!.permissions["project.task.read"]).toBe("PROJ");
    await deleteCustomRole(db, t.owner, t.orgId, id);
    expect(await listCustomRoles(db, t.owner, t.orgId)).toEqual([]);
  });

  it("lets Admins give only roles within their own reach", async () => {
    const t = await makeTeam(db, "admin", "member", "viewer");
    const shop = await createCustomRole(db, t.owner, t.orgId, cashier);
    const books = await createCustomRole(db, t.owner, t.orgId, {
      name: "Bookkeeper",
      permissions: { "finance.income.create": "ALL", "finance.income.read": "ALL" },
    });
    await changeMemberRole(db, t.admin, t.orgId, t.member.userId, { roleKey: roleChoiceOf(shop) });
    // Admins can't do finance, so can't give a role that can
    expect(
      await code(
        changeMemberRole(db, t.admin, t.orgId, t.viewer.userId, { roleKey: roleChoiceOf(books) }),
      ),
    ).toBe("FORBIDDEN");
    expect(
      await code(
        changeMemberRole(db, t.owner, t.orgId, t.viewer.userId, {
          roleKey: roleChoiceOf("6f0e8a7e-1c1b-4a43-9e8b-1b5f2c3d4e5f"),
        }),
      ),
    ).toBe("VALIDATION");
    await changeMemberRole(db, t.owner, t.orgId, t.viewer.userId, { roleKey: roleChoiceOf(books) });

    // a Cashier can't manage people at all
    expect(await code(setMemberStatus(db, t.member, t.orgId, t.viewer.userId, "disabled"))).toBe(
      "FORBIDDEN",
    );
  });

  it("invites someone straight into a custom role", async () => {
    const t = await makeTeam(db);
    const id = await createCustomRole(db, t.owner, t.orgId, cashier);
    const ann = person("ann");
    const { token } = await inviteMember(db, t.owner, t.orgId, {
      email: ann.email,
      roleKey: roleChoiceOf(id),
    });
    expect(await previewInvitation(db, ann, token)).toMatchObject({
      status: "ok",
      roleKey: "member",
      roleName: "Cashier",
    });
    await acceptInvitation(db, ann, token);
    expect((await access(ann, t.orgId))!.customRole?.name).toBe("Cashier");
  });
});
