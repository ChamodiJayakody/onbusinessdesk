import { describe, expect, it } from "vitest";
import {
  canAssignCustomRole,
  cleanCustomPermissions,
  CUSTOM_ROLE_CHOICES,
  customPermissionsFrom,
  customRoleIdOf,
  roleChoiceOf,
} from "./custom-roles";

describe("custom roles", () => {
  it("offers only what a role other than Owner can have, at those scopes", () => {
    expect(CUSTOM_ROLE_CHOICES["org.ownership.transfer"]).toBeUndefined();
    expect(CUSTOM_ROLE_CHOICES["iam.permission.grant_sensitive"]).toBeUndefined();
    expect(CUSTOM_ROLE_CHOICES["billing.invoices.read"]).toBeUndefined(); // phase 2
    expect(CUSTOM_ROLE_CHOICES["project.task.update"]).toEqual(["ALL", "PROJ", "OWN"]);
    // only granted to built-in roles: offered for the whole business
    expect(CUSTOM_ROLE_CHOICES["hr.staff.manage"]).toEqual(["ALL"]);
    expect(CUSTOM_ROLE_CHOICES["sales.sale.record"]).toEqual(["ALL"]);
  });

  it("drops anything it can't have", () => {
    expect(
      cleanCustomPermissions({
        "sales.sale.record": "ALL",
        "project.task.update": "LINKED",
        "org.ownership.transfer": "ALL",
        "not.a.permission": "ALL",
      }),
    ).toEqual({ "sales.sale.record": "ALL" });
  });

  it("starts from a built-in role without its granted extras", () => {
    const member = customPermissionsFrom("member");
    expect(member["project.task.update"]).toBe("OWN");
    expect(member["hr.staff.manage"]).toBeUndefined();
  });

  it("lets Admins give only roles within their own reach", () => {
    expect(canAssignCustomRole("owner", { "finance.income.create": "ALL" })).toBe(true);
    expect(canAssignCustomRole("admin", { "sales.sale.record": "ALL" })).toBe(true);
    expect(canAssignCustomRole("admin", { "finance.income.create": "ALL" })).toBe(false);
    expect(canAssignCustomRole("project_manager", {})).toBe(false);
  });

  it("reads and writes the form value", () => {
    const id = "6f0e8a7e-1c1b-4a43-9e8b-1b5f2c3d4e5f";
    expect(customRoleIdOf(roleChoiceOf(id))).toBe(id);
    expect(customRoleIdOf("member")).toBeNull();
  });
});
