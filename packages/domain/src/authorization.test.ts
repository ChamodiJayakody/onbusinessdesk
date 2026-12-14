import { describe, expect, it } from "vitest";
import { canAssignRole, effectivePermissions, resolveScope, scopeCovers } from "./authorization";
import { PERMISSIONS, ROLE_KEYS, ROLE_PERMISSIONS, type PermissionKey } from "./permissions";

describe("permission catalogue", () => {
  it("matches the final sheet (86 permissions: 79 + 3 People & HR + 1 Sales + 2 Logistics + 1 Integrations rows, counts per role)", () => {
    expect(Object.keys(PERMISSIONS)).toHaveLength(86);
    const counts = Object.fromEntries(
      ROLE_KEYS.map((r) => [r, Object.keys(ROLE_PERMISSIONS[r]).length]),
    );
    expect(counts).toEqual({
      owner: 86,
      admin: 46,
      finance_manager: 53,
      project_manager: 40,
      member: 20,
      viewer: 7,
    });
  });

  it("only references permissions that exist", () => {
    for (const role of ROLE_KEYS) {
      for (const key of Object.keys(ROLE_PERMISSIONS[role])) {
        expect(PERMISSIONS).toHaveProperty([key]);
      }
    }
  });
});

describe("resolveScope", () => {
  it("gives the Owner every pilot permission", () => {
    expect(resolveScope("owner", "finance.invoice.void")).toBe("ALL");
    expect(resolveScope("owner", "org.ownership.transfer")).toBe("ALL");
  });

  it("denies by default", () => {
    expect(resolveScope("member", "finance.invoice.read")).toBeNull();
    expect(resolveScope("viewer", "agents.run.workspace_assistant")).toBeNull();
    expect(resolveScope("admin", "finance.dashboard.read")).toBeNull();
  });

  it("returns narrower scopes", () => {
    expect(resolveScope("member", "project.task.update")).toBe("OWN");
    expect(resolveScope("project_manager", "project.project.update")).toBe("PROJ");
    expect(resolveScope("viewer", "file.file.read")).toBe("LINKED");
  });

  it("turns GRANT on only when the Owner granted it", () => {
    expect(resolveScope("finance_manager", "agents.run.cfo")).toBeNull();
    const grants = new Set<PermissionKey>(["agents.run.cfo"]);
    expect(resolveScope("finance_manager", "agents.run.cfo", grants)).toBe("ALL");
    // a grant can't give a role something its template doesn't offer
    expect(resolveScope("member", "agents.run.cfo", grants)).toBeNull();
  });

  it("keeps phase 2 permissions off until enabled", () => {
    expect(resolveScope("owner", "billing.seats.manage")).toBeNull();
    expect(resolveScope("owner", "billing.seats.manage", undefined, { phase2Enabled: true })).toBe(
      "ALL",
    );
  });
});

describe("effectivePermissions", () => {
  it("lists what a Viewer can do in the pilot", () => {
    expect(Object.keys(effectivePermissions("viewer")).sort()).toEqual([
      "file.file.read",
      "hr.staff.read",
      "iam.member.read",
      "iam.role.read",
      "org.settings.read",
      "project.project.read",
      "project.task.read",
    ]);
  });
});

describe("canAssignRole", () => {
  it("never lets an Admin create an Owner", () => {
    expect(canAssignRole("admin", "owner")).toBe(false);
    expect(canAssignRole("admin", "finance_manager")).toBe(true);
    expect(canAssignRole("owner", "owner")).toBe(true);
    expect(canAssignRole("finance_manager", "member")).toBe(false);
  });
});

describe("scopeCovers", () => {
  it("checks record facts for scoped permissions", () => {
    expect(scopeCovers("ALL", {})).toBe(true);
    expect(scopeCovers("PROJ", { isProjectMember: false })).toBe(false);
    expect(scopeCovers("OWN", { isOwnRecord: true })).toBe(true);
  });
});
