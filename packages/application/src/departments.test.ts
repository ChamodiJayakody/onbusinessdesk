import { createDb, type Db } from "@obd/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { updateBranding } from "./branding";
import { listDepartments, updateDepartment } from "./departments";
import { code, makeTeam } from "./test-helpers";
import { loadWorkspace } from "./workspace";

const url = process.env.DATABASE_URL_APP;

describe.skipIf(!url)("departments", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  it("renames a department, gives it a manager and switches it off", async () => {
    const t = await makeTeam(db, "admin", "member");
    const first = await listDepartments(db, t.admin, t.orgId);
    expect(first.departments.map((d) => d.key)).toEqual([
      "projects",
      "crm",
      "sales",
      "logistics",
      "people",
      "finance",
      "admin",
    ]);
    expect(first.departments.every((d) => d.active)).toBe(true);

    await updateDepartment(db, t.admin, t.orgId, "projects", {
      name: "Delivery",
      managerUserId: t.member.userId,
      active: "on",
    });
    await updateDepartment(db, t.admin, t.orgId, "finance", { name: "", active: "" });

    const after = await listDepartments(db, t.owner, t.orgId);
    const ops = after.departments.find((d) => d.key === "projects")!;
    expect(ops).toMatchObject({ name: "Delivery", defaultName: "Operations", active: true });
    expect(ops.manager?.userId).toBe(t.member.userId);
    expect(after.departments.find((d) => d.key === "finance")).toMatchObject({
      name: "Finance & Accounting", // an empty name goes back to the default
      active: false,
    });

    // the sidebar gets the names and the switched-on departments
    const ws = await loadWorkspace(db, t.member, t.orgId);
    expect(ws.org?.departmentNames?.projects).toBe("Delivery");
    expect(ws.org?.departments).toContain("projects");
    expect(ws.org?.departments).not.toContain("finance");
    expect(ws.org?.departments).toContain("support"); // no pages yet: stays on

    // the setup/settings switches keep names and managers
    await updateBranding(db, t.owner, t.orgId, { departments: ["projects", "finance"] });
    const again = await listDepartments(db, t.owner, t.orgId);
    expect(again.departments.find((d) => d.key === "projects")?.name).toBe("Delivery");
    expect(again.departments.find((d) => d.key === "finance")?.active).toBe(true);
  });

  it("guards the rules", async () => {
    const t = await makeTeam(db, "admin", "member");
    const other = await makeTeam(db, "member");
    expect(
      await code(updateDepartment(db, t.member, t.orgId, "projects", { name: "X", active: "on" })),
    ).toBe("FORBIDDEN");
    expect(await code(updateDepartment(db, t.admin, t.orgId, "admin", { active: "" }))).toBe(
      "VALIDATION",
    );
    expect(
      await code(
        updateDepartment(db, t.admin, t.orgId, "projects", {
          managerUserId: other.member.userId,
          active: "on",
        }),
      ),
    ).toBe("VALIDATION");
    // departments without pages yet can't be changed
    expect(await code(updateDepartment(db, t.admin, t.orgId, "support", { active: "" }))).toBe(
      "NOT_FOUND",
    );
    expect(await code(updateDepartment(db, t.admin, t.orgId, "nonsense", { active: "on" }))).toBe(
      "NOT_FOUND",
    );
    // another business's names never leak
    await updateDepartment(db, t.admin, t.orgId, "projects", { name: "Secret ops", active: "on" });
    const theirs = await loadWorkspace(db, other.member, other.orgId);
    expect(theirs.org?.departmentNames?.projects).toBe("Operations");
  });
});
