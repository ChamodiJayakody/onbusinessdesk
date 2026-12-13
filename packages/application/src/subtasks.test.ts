import { createDb, type Db } from "@obd/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createContact } from "./contacts";
import { createDeal } from "./deals";
import { MemoryFileStore } from "./file-store";
import { listFiles, uploadFile } from "./files";
import { createProject } from "./projects";
import { createSubTask, createTask, deleteTask, getTask, listSubTasks } from "./tasks";
import { code, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;

describe.skipIf(!url)("sub-tasks and deal files", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  it("adds sub-tasks one level deep, counts them, and deletes them with their task", async () => {
    const t = await makeTeam(db);
    const { id: projectId } = await createProject(db, t.owner, t.orgId, { name: "Book shop" });
    const parent = await createTask(db, t.owner, t.orgId, projectId, { title: "Home page" });
    const a = await createSubTask(db, t.owner, t.orgId, parent.id, { title: "Hero text" });
    await createSubTask(db, t.owner, t.orgId, parent.id, {
      title: "Photos",
      status: "done",
    });

    const subs = await listSubTasks(db, t.owner, t.orgId, parent.id);
    expect(subs.canCreate).toBe(true);
    expect(subs.tasks.map((x) => x.title)).toEqual(["Hero text", "Photos"]);
    expect(subs.tasks[0]).toMatchObject({ parentTaskId: parent.id, parentNumber: parent.number });

    const p = await getTask(db, t.owner, t.orgId, parent.id);
    expect(p).toMatchObject({ subtaskCount: 2, subtaskDone: 1 });

    // no sub-tasks of sub-tasks
    expect(await code(createSubTask(db, t.owner, t.orgId, a.id, { title: "Deeper" }))).toBe(
      "VALIDATION",
    );
    expect((await listSubTasks(db, t.owner, t.orgId, a.id)).canCreate).toBe(false);

    await deleteTask(db, t.owner, t.orgId, parent.id);
    expect(await code(getTask(db, t.owner, t.orgId, a.id))).toBe("NOT_FOUND");
  });

  it("keeps files on a deal for people who can see the deal", async () => {
    const t = await makeTeam(db, "viewer");
    const store = new MemoryFileStore();
    const client = await createContact(db, t.owner, t.orgId, { name: "Book shop" });
    const deal = await createDeal(db, t.owner, t.orgId, {
      title: "Shop website",
      contactId: client.id,
      value: "100,000",
      stage: "proposal",
    });
    const on = { ownerType: "deal", ownerId: deal.id };
    await uploadFile(db, store, t.owner, t.orgId, {
      ...on,
      name: "brief.pdf",
      bytes: new TextEncoder().encode("%PDF-1.4 brief"),
    });
    expect((await listFiles(db, t.owner, t.orgId, on)).files.map((f) => f.name)).toEqual([
      "brief.pdf",
    ]);
    expect(
      await code(
        listFiles(db, t.owner, t.orgId, {
          ownerType: "deal",
          ownerId: "00000000-0000-4000-8000-000000000000",
        }),
      ),
    ).toBe("NOT_FOUND");
  });
});
