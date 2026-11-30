import { createDb, type Db } from "@obd/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addProjectMember,
  createProject,
  removeProjectMember,
  setProjectArchived,
} from "./projects";
import {
  createTask,
  deleteTask,
  listMyTasks,
  listProjectTasks,
  setTaskStatus,
  updateTask,
} from "./tasks";
import { code, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;

describe.skipIf(!url)("tasks", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  /** A team with a project that everyone listed in `on` has been added to. */
  async function setup<R extends string>(roles: R[], on: R[]) {
    const t = await makeTeam(db, ...roles);
    const project = await createProject(db, t.owner, t.orgId, { name: "Launch" });
    for (const r of on) await addProjectMember(db, t.owner, t.orgId, project.id, t[r].userId);
    return { ...t, projectId: project.id };
  }
  const titles = async (
    t: { orgId: string; projectId: string },
    who: Parameters<typeof listMyTasks>[1],
  ) => (await listProjectTasks(db, who, t.orgId, t.projectId)).tasks.map((x) => x.title);

  it("creates, assigns, completes and lists tasks", async () => {
    const t = await setup(["member"], ["member"]);
    const { id } = await createTask(db, t.owner, t.orgId, t.projectId, {
      title: "Write copy",
      dueDate: "2026-11-20",
      assigneeId: t.member.userId,
    });
    await createTask(db, t.owner, t.orgId, t.projectId, {
      title: "No date",
      assigneeId: t.member.userId,
    });
    await createTask(db, t.owner, t.orgId, t.projectId, {
      title: "Sooner",
      dueDate: "2026-11-18",
      assigneeId: t.member.userId,
    });

    expect((await listMyTasks(db, t.member, t.orgId)).map((x) => x.title)).toEqual([
      "Sooner",
      "Write copy",
      "No date",
    ]);
    expect(await listMyTasks(db, t.owner, t.orgId)).toEqual([]);

    await setTaskStatus(db, t.member, t.orgId, id, "done");
    expect((await listMyTasks(db, t.member, t.orgId)).map((x) => x.title)).toEqual([
      "Sooner",
      "No date",
    ]);
    const list = await listProjectTasks(db, t.owner, t.orgId, t.projectId);
    expect(list.tasks.at(-1)).toMatchObject({ title: "Write copy", status: "done" }); // done goes last
    expect(list.can).toEqual({ read: true, create: true, assign: true });
    expect(await code(setTaskStatus(db, t.member, t.orgId, id, "paused"))).toBe("VALIDATION");
  });

  it("lets a Member work on their own tasks only", async () => {
    const t = await setup(["member", "project_manager"], ["member", "project_manager"]);
    const pm = t.project_manager;
    const theirs = await createTask(db, pm, t.orgId, t.projectId, {
      title: "PM's task",
      assigneeId: pm.userId,
    });
    const assigned = await createTask(db, pm, t.orgId, t.projectId, {
      title: "For member",
      assigneeId: t.member.userId,
    });

    // create: may take a task themselves, but not hand one to someone else
    expect(
      await code(
        createTask(db, t.member, t.orgId, t.projectId, {
          title: "Mine",
          assigneeId: t.member.userId,
        }),
      ),
    ).toBe("OK");
    expect(
      await code(createTask(db, t.member, t.orgId, t.projectId, { title: "Unassigned" })),
    ).toBe("OK");
    expect(
      await code(
        createTask(db, t.member, t.orgId, t.projectId, { title: "Push", assigneeId: pm.userId }),
      ),
    ).toBe("FORBIDDEN");

    // update: own tasks yes, other people's no, and no re-assigning to others
    const edit = (assigneeId: string | null) => ({
      title: "For member",
      status: "in_progress",
      assigneeId,
    });
    expect(await code(updateTask(db, t.member, t.orgId, assigned.id, edit(t.member.userId)))).toBe(
      "OK",
    );
    expect(await code(updateTask(db, t.member, t.orgId, assigned.id, edit(pm.userId)))).toBe(
      "FORBIDDEN",
    );
    expect(await code(setTaskStatus(db, t.member, t.orgId, theirs.id, "done"))).toBe("FORBIDDEN");
    expect(await code(deleteTask(db, t.member, t.orgId, assigned.id))).toBe("FORBIDDEN");

    const seen = await listProjectTasks(db, t.member, t.orgId, t.projectId);
    expect(seen.can).toEqual({ read: true, create: true, assign: false });
    expect(Object.fromEntries(seen.tasks.map((x) => [x.title, x.canUpdate]))).toEqual({
      "PM's task": false,
      "For member": true,
      Mine: true,
      Unassigned: true,
    });
  });

  it("lets a Project Manager run tasks only on their projects", async () => {
    const t = await setup(["project_manager", "member", "viewer"], ["viewer"]);
    const pm = t.project_manager;
    const task = await createTask(db, t.owner, t.orgId, t.projectId, { title: "Owner's task" });

    // not on the project: can read (ALL) but not create, edit or delete (PROJ)
    expect(await titles(t, pm)).toEqual(["Owner's task"]);
    expect(await code(createTask(db, pm, t.orgId, t.projectId, { title: "Nope" }))).toBe(
      "FORBIDDEN",
    );
    expect(await code(deleteTask(db, pm, t.orgId, task.id))).toBe("FORBIDDEN");

    await addProjectMember(db, t.owner, t.orgId, t.projectId, pm.userId);
    // the assignee must be on the project
    const give = (assigneeId: string) =>
      code(
        updateTask(db, pm, t.orgId, task.id, { title: "Owner's task", status: "todo", assigneeId }),
      );
    expect(await give(t.member.userId)).toBe("VALIDATION");
    await addProjectMember(db, pm, t.orgId, t.projectId, t.member.userId);
    expect(await give(t.member.userId)).toBe("OK");

    // a Viewer reads, nothing more
    expect(await titles(t, t.viewer)).toEqual(["Owner's task"]);
    expect(await code(createTask(db, t.viewer, t.orgId, t.projectId, { title: "Nope" }))).toBe(
      "FORBIDDEN",
    );
    expect(await code(setTaskStatus(db, t.viewer, t.orgId, task.id, "done"))).toBe("FORBIDDEN");
    expect(await code(deleteTask(db, pm, t.orgId, task.id))).toBe("OK");
  });

  it("hides tasks of projects a person is not on", async () => {
    const t = await setup(["member", "finance_manager"], []);
    const task = await createTask(db, t.owner, t.orgId, t.projectId, { title: "Hidden" });

    // Member: can't see the project at all
    expect(await code(listProjectTasks(db, t.member, t.orgId, t.projectId))).toBe("NOT_FOUND");
    expect(await code(setTaskStatus(db, t.member, t.orgId, task.id, "done"))).toBe("NOT_FOUND");
    // Finance Manager: sees the project, but tasks only on their own projects
    const fm = await listProjectTasks(db, t.finance_manager, t.orgId, t.projectId);
    expect(fm).toEqual({ tasks: [], can: { read: false, create: false, assign: false } });
    expect(await code(setTaskStatus(db, t.finance_manager, t.orgId, task.id, "done"))).toBe(
      "NOT_FOUND",
    );

    // another business
    const other = await makeTeam(db);
    expect(await code(setTaskStatus(db, other.owner, other.orgId, task.id, "done"))).toBe(
      "NOT_FOUND",
    );
    expect(await code(setTaskStatus(db, other.owner, t.orgId, task.id, "done"))).toBe("FORBIDDEN");
  });

  it("hands tasks back when someone leaves a project, and freezes archived projects", async () => {
    const t = await setup(["member"], ["member"]);
    const open = await createTask(db, t.owner, t.orgId, t.projectId, {
      title: "Open",
      assigneeId: t.member.userId,
    });
    const done = await createTask(db, t.owner, t.orgId, t.projectId, {
      title: "Done",
      assigneeId: t.member.userId,
    });
    await setTaskStatus(db, t.member, t.orgId, done.id, "done");

    await removeProjectMember(db, t.owner, t.orgId, t.projectId, t.member.userId);
    const after = (await listProjectTasks(db, t.owner, t.orgId, t.projectId)).tasks;
    expect(after.find((x) => x.id === open.id)?.assigneeId).toBeNull();
    expect(after.find((x) => x.id === done.id)?.assigneeId).toBe(t.member.userId); // history kept
    expect(await listMyTasks(db, t.member, t.orgId)).toEqual([]);

    await setProjectArchived(db, t.owner, t.orgId, t.projectId, true);
    expect(await code(createTask(db, t.owner, t.orgId, t.projectId, { title: "Late" }))).toBe(
      "CONFLICT",
    );
    expect(await code(setTaskStatus(db, t.owner, t.orgId, open.id, "done"))).toBe("CONFLICT");
    expect((await listProjectTasks(db, t.owner, t.orgId, t.projectId)).can.create).toBe(false);
  });

  it("validates input", async () => {
    const t = await setup([], []);
    const make = (input: object) => code(createTask(db, t.owner, t.orgId, t.projectId, input));
    expect(await make({ title: "x" })).toBe("VALIDATION");
    expect(await make({ title: "Bad date", dueDate: "soon" })).toBe("VALIDATION");
    expect(await make({ title: "Bad person", assigneeId: "nobody" })).toBe("VALIDATION");
    expect(await code(deleteTask(db, t.owner, t.orgId, "not-a-uuid"))).toBe("NOT_FOUND");
  });
});
