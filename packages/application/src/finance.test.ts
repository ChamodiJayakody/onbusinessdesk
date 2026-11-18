import { createDb, type Db } from "@obd/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createContact, deleteContact } from "./contacts";
import {
  createCategory,
  createEntry,
  deleteEntry,
  getEntry,
  listCategories,
  listEntries,
  renameCategory,
  setCategoryArchived,
  updateEntry,
} from "./finance";
import { addProjectMember, createProject } from "./projects";
import { code, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;

describe.skipIf(!url)("income, expenses and categories", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  const cat = async (
    t: { orgId: string; owner: Parameters<typeof listCategories>[1] },
    kind: "income" | "expense",
    name: string,
  ) => (await listCategories(db, t.owner, t.orgId, kind)).find((c) => c.name === name)!.id;

  it("starts every business with default categories", async () => {
    const t = await makeTeam(db);
    expect((await listCategories(db, t.owner, t.orgId, "expense")).map((c) => c.name)).toContain(
      "Rent",
    );
    expect((await listCategories(db, t.owner, t.orgId, "income")).map((c) => c.name)).toEqual([
      "Other income",
      "Sales",
      "Services",
    ]);
  });

  it("records expenses in cents without rounding errors, and totals them", async () => {
    const t = await makeTeam(db);
    const rent = await cat(t, "expense", "Rent");
    const add = (amount: string, entryDate: string) =>
      createEntry(db, t.owner, t.orgId, "expense", {
        entryDate,
        amount,
        description: "Test",
        categoryId: rent,
      });
    await add("0.10", "2026-11-01");
    await add("0.20", "2026-11-15");
    await add("1,250.50", "2026-11-30");
    await add("99", "2026-10-31");

    const nov = await listEntries(db, t.owner, t.orgId, "expense", {
      from: "2026-11-01",
      to: "2026-11-30",
    });
    expect(nov.entries.map((e) => e.amount)).toEqual(["1250.50", "0.20", "0.10"]); // newest first
    expect(nov.total).toBe("1250.80");
    expect(nov.currency).toBe("LKR");
    expect(nov.entries[0]).toMatchObject({
      categoryName: "Rent",
      canUpdate: true,
      canDelete: true,
    });
    expect((await listEntries(db, t.owner, t.orgId, "expense")).total).toBe("1349.80");
    expect((await listEntries(db, t.owner, t.orgId, "income")).entries).toEqual([]);
  });

  it("validates amounts, dates and links", async () => {
    const t = await makeTeam(db);
    const other = await makeTeam(db);
    const otherClient = await createContact(db, other.owner, other.orgId, { name: "Not yours" });
    const sales = await cat(t, "income", "Sales");
    const base = { entryDate: "2026-11-18", amount: "100", description: "Valid" };
    const add = (kind: "income" | "expense", extra: object) =>
      code(createEntry(db, t.owner, t.orgId, kind, { ...base, ...extra }));

    expect(await add("expense", {})).toBe("OK");
    for (const amount of ["0", "-5", "12.345", "abc", ""])
      expect(await add("expense", { amount })).toBe("VALIDATION");
    expect(await add("expense", { entryDate: "18/11/2026" })).toBe("VALIDATION");
    expect(await add("expense", { categoryId: sales })).toBe("VALIDATION"); // income category on an expense
    expect(await add("income", { contactId: otherClient.id })).toBe("VALIDATION"); // another business's contact
    expect(await add("income", { categoryId: sales })).toBe("OK");
  });

  it("follows the roles: Finance Manager does everything, Admin nothing", async () => {
    const t = await makeTeam(db, "finance_manager", "admin", "member");
    const add = (who: typeof t.owner, kind: "income" | "expense") =>
      code(
        createEntry(db, who, t.orgId, kind, {
          entryDate: "2026-11-18",
          amount: "10",
          description: "Role test",
        }),
      );
    expect(await add(t.finance_manager, "income")).toBe("OK");
    expect(await add(t.finance_manager, "expense")).toBe("OK");
    expect(await add(t.admin, "expense")).toBe("FORBIDDEN");
    expect(await add(t.member, "expense")).toBe("FORBIDDEN");
    expect(await code(listEntries(db, t.admin, t.orgId, "income"))).toBe("FORBIDDEN");
    expect(
      await code(createCategory(db, t.admin, t.orgId, { kind: "expense", name: "Nope" })),
    ).toBe("FORBIDDEN");
  });

  it("lets a Project Manager record costs only on their projects, and edit only their own", async () => {
    const t = await makeTeam(db, "project_manager");
    const pm = t.project_manager;
    const mine = await createProject(db, pm, t.orgId, { name: "PM project" });
    const notMine = await createProject(db, t.owner, t.orgId, { name: "Owner project" });
    const cost = (projectId: string | null, who = pm) =>
      createEntry(db, who, t.orgId, "expense", {
        entryDate: "2026-11-18",
        amount: "500",
        description: "Materials",
        projectId,
      });

    expect(await code(cost(null))).toBe("FORBIDDEN");
    expect(await code(cost(notMine.id))).toBe("FORBIDDEN");
    const own = await cost(mine.id);
    const ownersOnMine = await cost(mine.id, t.owner);
    await cost(notMine.id, t.owner);
    expect(
      await code(
        createEntry(db, pm, t.orgId, "income", {
          entryDate: "2026-11-18",
          amount: "1",
          description: "No",
        }),
      ),
    ).toBe("FORBIDDEN");

    // sees only expenses on their projects
    const seen = await listEntries(db, pm, t.orgId, "expense");
    expect(seen.entries.map((e) => [e.projectName, e.canUpdate, e.canDelete])).toEqual([
      ["PM project", false, false], // the Owner's, recorded last, so listed first
      ["PM project", true, false], // the PM's own
    ]);
    expect(seen.total).toBe("1000.00");

    const edit = (id: string, projectId: string) =>
      code(
        updateEntry(db, pm, t.orgId, "expense", id, {
          entryDate: "2026-11-18",
          amount: "600",
          description: "Edited",
          projectId,
        }),
      );
    expect(await edit(own.id, mine.id)).toBe("OK");
    expect(await edit(own.id, notMine.id)).toBe("FORBIDDEN"); // can't move it off their projects
    expect(await edit(ownersOnMine.id, mine.id)).toBe("FORBIDDEN"); // not theirs
    expect(await code(deleteEntry(db, pm, t.orgId, "expense", own.id))).toBe("FORBIDDEN");
  });

  it("hides deleted records but keeps the row, and protects linked contacts", async () => {
    const t = await makeTeam(db);
    const supplier = await createContact(db, t.owner, t.orgId, {
      name: "Paper Co",
      kind: "supplier",
    });
    const e = await createEntry(db, t.owner, t.orgId, "expense", {
      entryDate: "2026-11-18",
      amount: "75.25",
      description: "Paper",
      contactId: supplier.id,
    });
    expect((await getEntry(db, t.owner, t.orgId, "expense", e.id)).contactName).toBe("Paper Co");
    expect(await code(deleteContact(db, t.owner, t.orgId, supplier.id))).toBe("CONFLICT");

    await deleteEntry(db, t.owner, t.orgId, "expense", e.id);
    expect((await listEntries(db, t.owner, t.orgId, "expense")).entries).toEqual([]);
    expect(await code(getEntry(db, t.owner, t.orgId, "expense", e.id))).toBe("NOT_FOUND");
    expect(await code(deleteEntry(db, t.owner, t.orgId, "expense", e.id))).toBe("NOT_FOUND");
    // the hidden record still links the contact, so it still can't be deleted
    expect(await code(deleteContact(db, t.owner, t.orgId, supplier.id))).toBe("CONFLICT");
  });

  it("manages categories; archived ones stay on old records", async () => {
    const t = await makeTeam(db);
    const { id } = await createCategory(db, t.owner, t.orgId, { kind: "expense", name: "Fuel" });
    expect(
      await code(createCategory(db, t.owner, t.orgId, { kind: "expense", name: "fuel" })),
    ).toBe("CONFLICT");
    expect(await code(renameCategory(db, t.owner, t.orgId, id, "Rent"))).toBe("CONFLICT");
    await renameCategory(db, t.owner, t.orgId, id, "Fuel & parking");

    const e = await createEntry(db, t.owner, t.orgId, "expense", {
      entryDate: "2026-11-18",
      amount: "20",
      description: "Parking",
      categoryId: id,
    });
    await setCategoryArchived(db, t.owner, t.orgId, id, true);
    expect(
      (await listCategories(db, t.owner, t.orgId, "expense")).map((c) => c.name),
    ).not.toContain("Fuel & parking");
    expect((await getEntry(db, t.owner, t.orgId, "expense", e.id)).categoryName).toBe(
      "Fuel & parking",
    );
    // an archived category can't be picked for a new record, but editing an old one keeps it
    expect(
      await code(
        createEntry(db, t.owner, t.orgId, "expense", {
          entryDate: "2026-11-18",
          amount: "5",
          description: "New",
          categoryId: id,
        }),
      ),
    ).toBe("VALIDATION");
    expect(
      await code(
        updateEntry(db, t.owner, t.orgId, "expense", e.id, {
          entryDate: "2026-11-18",
          amount: "25",
          description: "Parking",
          categoryId: id,
        }),
      ),
    ).toBe("OK");
  });

  it("keeps businesses apart", async () => {
    const a = await makeTeam(db);
    const b = await makeTeam(db);
    const e = await createEntry(db, b.owner, b.orgId, "income", {
      entryDate: "2026-11-18",
      amount: "1",
      description: "B's",
    });
    expect(await code(getEntry(db, a.owner, a.orgId, "income", e.id))).toBe("NOT_FOUND");
    expect(await code(deleteEntry(db, a.owner, a.orgId, "income", e.id))).toBe("NOT_FOUND");
    expect(await code(listEntries(db, a.owner, b.orgId, "income"))).toBe("FORBIDDEN");
    // project members who aren't finance people see nothing
    const t = await makeTeam(db, "member");
    const p = await createProject(db, t.owner, t.orgId, { name: "Shared" });
    await addProjectMember(db, t.owner, t.orgId, p.id, t.member.userId);
    expect(await code(listEntries(db, t.member, t.orgId, "expense"))).toBe("FORBIDDEN");
  });
});
