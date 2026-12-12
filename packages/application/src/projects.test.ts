import { createDb, type Db } from "@obd/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createContact, deleteContact, listContacts, updateContact } from "./contacts";
import { listMembers } from "./invitations";
import {
  addProjectMember,
  createProject,
  deleteProject,
  getProject,
  listProjects,
  removeProjectMember,
  setProjectArchived,
  updateProject,
  updateProjectRow,
} from "./projects";
import { createInvoice } from "./invoices";
import { createTask, listProjectTasks } from "./tasks";
import { code, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;

describe.skipIf(!url)("clients and projects", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  it("creates a client and a project; the creator joins the project", async () => {
    const t = await makeTeam(db);
    const client = await createContact(db, t.owner, t.orgId, {
      name: "Acme Lanka",
      email: "",
      phone: "0771234567",
    });
    expect(client).toMatchObject({ name: "Acme Lanka", kind: "client", email: null });

    const { id } = await createProject(db, t.owner, t.orgId, {
      name: "Website redesign",
      clientId: client.id,
      startDate: "2026-11-16",
      dueDate: "2026-12-20",
    });
    const project = await getProject(db, t.owner, t.orgId, id);
    expect(project).toMatchObject({
      name: "Website redesign",
      status: "active",
      clientName: "Acme Lanka",
      dueDate: "2026-12-20",
    });
    expect(project.members.map((m) => m.userId)).toEqual([t.owner.userId]);
    expect(project.can).toEqual({ update: true, archive: true, delete: true, manageMembers: true });
    expect(await listProjects(db, t.owner, t.orgId)).toMatchObject([
      { id, clientName: "Acme Lanka" },
    ]);
  });

  it("shows Members only the projects, clients and people of their own projects", async () => {
    const t = await makeTeam(db, "member", "viewer");
    const clientA = await createContact(db, t.owner, t.orgId, { name: "Client A" });
    await createContact(db, t.owner, t.orgId, { name: "Client B" });
    const a = await createProject(db, t.owner, t.orgId, {
      name: "Project A",
      clientId: clientA.id,
    });
    const b = await createProject(db, t.owner, t.orgId, { name: "Project B" });

    expect(await listProjects(db, t.member, t.orgId)).toEqual([]);
    expect(await listContacts(db, t.member, t.orgId)).toEqual([]);
    expect(await code(getProject(db, t.member, t.orgId, a.id))).toBe("NOT_FOUND");
    expect((await listMembers(db, t.member, t.orgId)).map((m) => m.userId)).toEqual([
      t.member.userId,
    ]);

    await addProjectMember(db, t.owner, t.orgId, a.id, t.member.userId);
    await addProjectMember(db, t.owner, t.orgId, a.id, t.member.userId); // twice is harmless

    expect((await listProjects(db, t.member, t.orgId)).map((p) => p.id)).toEqual([a.id]);
    expect((await listContacts(db, t.member, t.orgId)).map((c) => c.name)).toEqual(["Client A"]);
    expect(await code(getProject(db, t.member, t.orgId, b.id))).toBe("NOT_FOUND");
    const seen = await getProject(db, t.member, t.orgId, a.id);
    expect(seen.can).toEqual({
      update: false,
      archive: false,
      delete: false,
      manageMembers: false,
    });
    expect((await listMembers(db, t.member, t.orgId)).map((m) => m.userId).sort()).toEqual(
      [t.owner.userId, t.member.userId].sort(),
    );
    // a Viewer has no access to clients at all
    expect(await code(listContacts(db, t.viewer, t.orgId))).toBe("FORBIDDEN");

    await removeProjectMember(db, t.owner, t.orgId, a.id, t.member.userId);
    expect(await listProjects(db, t.member, t.orgId)).toEqual([]);
  });

  it("lets a Project Manager change only the projects they are on", async () => {
    const t = await makeTeam(db, "project_manager", "member", "finance_manager");
    const pm = t.project_manager;
    const mine = await createProject(db, pm, t.orgId, { name: "PM project" });
    const other = await createProject(db, t.owner, t.orgId, { name: "Owner project" });
    const edit = { name: "Renamed", status: "on_hold" };

    expect(await code(updateProject(db, pm, t.orgId, mine.id, edit))).toBe("OK");
    expect((await getProject(db, pm, t.orgId, mine.id)).status).toBe("on_hold");
    // a PM can see every project, but can't change one they're not on
    expect((await getProject(db, pm, t.orgId, other.id)).can.update).toBe(false);
    expect(await code(updateProject(db, pm, t.orgId, other.id, edit))).toBe("FORBIDDEN");
    expect(await code(addProjectMember(db, pm, t.orgId, other.id, t.member.userId))).toBe(
      "FORBIDDEN",
    );
    expect(await code(addProjectMember(db, pm, t.orgId, mine.id, t.member.userId))).toBe("OK");

    expect(await code(createProject(db, t.member, t.orgId, { name: "Nope" }))).toBe("FORBIDDEN");
    expect(await code(updateProject(db, t.finance_manager, t.orgId, mine.id, edit))).toBe(
      "FORBIDDEN",
    );
    expect(await code(updateProject(db, t.member, t.orgId, mine.id, edit))).toBe("FORBIDDEN");
  });

  it("keeps businesses apart", async () => {
    const a = await makeTeam(db);
    const b = await makeTeam(db);
    const clientOfB = await createContact(db, b.owner, b.orgId, { name: "B's client" });
    const projectOfB = await createProject(db, b.owner, b.orgId, { name: "B's project" });

    // another business's client can't be attached, even though its id is real
    expect(
      await code(createProject(db, a.owner, a.orgId, { name: "Sneaky", clientId: clientOfB.id })),
    ).toBe("VALIDATION");
    expect(await code(getProject(db, a.owner, a.orgId, projectOfB.id))).toBe("NOT_FOUND");
    expect(await code(getProject(db, a.owner, b.orgId, projectOfB.id))).toBe("FORBIDDEN");
    expect(await code(updateContact(db, a.owner, a.orgId, clientOfB.id, { name: "Hacked" }))).toBe(
      "NOT_FOUND",
    );
    expect(await code(addProjectMember(db, b.owner, b.orgId, projectOfB.id, a.owner.userId))).toBe(
      "VALIDATION",
    );
  });

  it("protects clients that have projects, and limits who can delete", async () => {
    const t = await makeTeam(db, "project_manager", "finance_manager");
    const busy = await createContact(db, t.project_manager, t.orgId, { name: "Busy client" });
    const idle = await createContact(db, t.project_manager, t.orgId, {
      name: "Idle supplier",
      kind: "supplier",
    });
    await createProject(db, t.owner, t.orgId, { name: "For busy", clientId: busy.id });

    expect(await code(deleteContact(db, t.project_manager, t.orgId, idle.id))).toBe("FORBIDDEN");
    expect(await code(deleteContact(db, t.finance_manager, t.orgId, busy.id))).toBe("CONFLICT");
    expect(await code(deleteContact(db, t.finance_manager, t.orgId, idle.id))).toBe("OK");
    expect((await listContacts(db, t.owner, t.orgId)).map((c) => c.name)).toEqual(["Busy client"]);
  });

  it("archives and restores", async () => {
    const t = await makeTeam(db);
    const { id } = await createProject(db, t.owner, t.orgId, { name: "Old work" });
    await setProjectArchived(db, t.owner, t.orgId, id, true);
    expect(await listProjects(db, t.owner, t.orgId)).toEqual([]);
    expect(
      (await listProjects(db, t.owner, t.orgId, { includeArchived: true })).map((p) => p.status),
    ).toEqual(["archived"]);
    expect(
      await code(updateProject(db, t.owner, t.orgId, id, { name: "Edit", status: "active" })),
    ).toBe("CONFLICT");
    await setProjectArchived(db, t.owner, t.orgId, id, false);
    expect((await getProject(db, t.owner, t.orgId, id)).status).toBe("active");
  });

  it("deletes a project only when its name is typed and it has no money records", async () => {
    const t = await makeTeam(db, "member");
    const client = await createContact(db, t.owner, t.orgId, { name: "Book shop" });
    const { id } = await createProject(db, t.owner, t.orgId, { name: "Shop website" });
    await createTask(db, t.owner, t.orgId, id, { title: "Home page" });
    expect(await code(deleteProject(db, null, t.member, t.orgId, id, "Shop website"))).not.toBe(
      "OK",
    );
    expect(await code(deleteProject(db, null, t.owner, t.orgId, id, "Shop"))).toBe("VALIDATION");
    expect(await code(deleteProject(db, null, t.owner, t.orgId, id, " Shop website "))).toBe("OK");
    expect(await code(getProject(db, t.owner, t.orgId, id))).toBe("NOT_FOUND");
    expect(await code(listProjectTasks(db, t.owner, t.orgId, id))).toBe("NOT_FOUND");

    const billed = await createProject(db, t.owner, t.orgId, { name: "Billed work" });
    await createInvoice(db, t.owner, t.orgId, {
      contactId: client.id,
      projectId: billed.id,
      dueDate: "2026-12-18",
      lines: [{ description: "Design", quantity: "1", unitPrice: "1000", taxRate: "0" }],
    });
    expect(await code(deleteProject(db, null, t.owner, t.orgId, billed.id, "Billed work"))).toBe(
      "CONFLICT",
    );
  });

  it("changes a project from its row, keeping the rest", async () => {
    const t = await makeTeam(db, "member");
    const { id } = await createProject(db, t.owner, t.orgId, {
      name: "Row edits",
      description: "Keep me",
      startDate: "2026-12-01",
      dueDate: "2026-12-20",
    });
    expect((await listProjects(db, t.owner, t.orgId))[0]?.canUpdate).toBe(true);
    await updateProjectRow(db, t.owner, t.orgId, id, { status: "on_hold" });
    await updateProjectRow(db, t.owner, t.orgId, id, {
      dueDate: "2026-12-31",
      name: "Row edits 2",
    });
    expect(await getProject(db, t.owner, t.orgId, id)).toMatchObject({
      name: "Row edits 2",
      status: "on_hold",
      description: "Keep me",
      startDate: "2026-12-01",
      dueDate: "2026-12-31",
    });
    expect(await code(updateProjectRow(db, t.owner, t.orgId, id, { dueDate: "2026-11-01" }))).toBe(
      "VALIDATION",
    );
    expect(await code(updateProjectRow(db, t.owner, t.orgId, id, { status: "archived" }))).toBe(
      "VALIDATION",
    );
  });

  it("validates input", async () => {
    const t = await makeTeam(db);
    const make = (input: object) => code(createProject(db, t.owner, t.orgId, input));
    expect(await make({ name: "X" })).toBe("VALIDATION");
    expect(await make({ name: "Dates", startDate: "2026-12-01", dueDate: "2026-11-01" })).toBe(
      "VALIDATION",
    );
    expect(await make({ name: "Bad date", dueDate: "tomorrow" })).toBe("VALIDATION");
    expect(await make({ name: "Bad client", clientId: "not-a-uuid" })).toBe("VALIDATION");
    expect(
      await code(createContact(db, t.owner, t.orgId, { name: "Bad mail", email: "nope" })),
    ).toBe("VALIDATION");
    expect(await code(getProject(db, t.owner, t.orgId, "not-a-uuid"))).toBe("NOT_FOUND");
  });
});
