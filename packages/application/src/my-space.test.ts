import { createDb, type Db } from "@obd/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setMemberStatus } from "./members";
import {
  addMyTodo,
  clearMyDoneTodos,
  deleteMyNote,
  deleteMyTodo,
  editMyTodo,
  getMyNote,
  listMyNotes,
  listMyTodos,
  pinMyNote,
  saveMyNote,
  toggleMyTodo,
} from "./my-space";
import { code, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;

describe.skipIf(!url)("my space", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  it("keeps a private to-do list", async () => {
    const t = await makeTeam(db, "member");
    expect(await code(addMyTodo(db, t.member, t.orgId, { text: "  " }))).toBe("VALIDATION");
    const call = await addMyTodo(db, t.member, t.orgId, { text: "Call the printer" });
    await addMyTodo(db, t.member, t.orgId, { text: "Send the report", dueOn: "2026-12-20" });
    await addMyTodo(db, t.member, t.orgId, { text: "Book the van", dueOn: "2026-12-16" });

    // dated ones first, soonest first
    let list = await listMyTodos(db, t.member, t.orgId);
    expect(list.open.map((x) => x.text)).toEqual([
      "Book the van",
      "Send the report",
      "Call the printer",
    ]);

    // the Owner of the business can't see, change or delete them
    expect((await listMyTodos(db, t.owner, t.orgId)).open).toEqual([]);
    expect(await code(toggleMyTodo(db, t.owner, t.orgId, call))).toBe("NOT_FOUND");
    expect(await code(deleteMyTodo(db, t.owner, t.orgId, call))).toBe("NOT_FOUND");
    expect(await code(editMyTodo(db, t.owner, t.orgId, call, { text: "x" }))).toBe("NOT_FOUND");

    await editMyTodo(db, t.member, t.orgId, call, { text: "Call the printer about cards" });
    await toggleMyTodo(db, t.member, t.orgId, call);
    list = await listMyTodos(db, t.member, t.orgId);
    expect(list.open).toHaveLength(2);
    expect(list.done.map((x) => x.text)).toEqual(["Call the printer about cards"]);
    expect(list.doneTotal).toBe(1);

    // untick puts it back; tick again and clear the done ones
    await toggleMyTodo(db, t.member, t.orgId, call);
    expect((await listMyTodos(db, t.member, t.orgId)).open).toHaveLength(3);
    await toggleMyTodo(db, t.member, t.orgId, call);
    expect(await clearMyDoneTodos(db, t.member, t.orgId)).toBe(1);
    expect((await listMyTodos(db, t.member, t.orgId)).done).toEqual([]);

    // someone disabled in the business loses access to it
    await setMemberStatus(db, t.owner, t.orgId, t.member.userId, "disabled");
    expect(await code(listMyTodos(db, t.member, t.orgId))).toBe("FORBIDDEN");
  });

  it("keeps private notes, pinned ones first", async () => {
    const t = await makeTeam(db, "admin");
    expect(await code(saveMyNote(db, t.admin, t.orgId, null, { title: "", body: " " }))).toBe(
      "VALIDATION",
    );
    const a = await saveMyNote(db, t.admin, t.orgId, null, {
      title: "",
      body: "## Supplier ideas\n- **Sarasavi** for books",
    });
    const b = await saveMyNote(db, t.admin, t.orgId, null, { title: "Meeting", body: "Agenda" });

    // no title: the first line is used, without its marks
    expect((await getMyNote(db, t.admin, t.orgId, a)).title).toBe("Supplier ideas");
    let notes = await listMyNotes(db, t.admin, t.orgId);
    expect(notes.map((n) => n.id)).toEqual([b, a]);
    expect(notes[1]!.preview).toBe("Supplier ideas Sarasavi for books");

    await pinMyNote(db, t.admin, t.orgId, a, true);
    notes = await listMyNotes(db, t.admin, t.orgId);
    expect(notes.map((n) => n.id)).toEqual([a, b]);

    await saveMyNote(db, t.admin, t.orgId, b, { title: "Meeting notes", body: "Agenda\nDone" });
    expect(await getMyNote(db, t.admin, t.orgId, b)).toMatchObject({
      title: "Meeting notes",
      body: "Agenda\nDone",
    });

    // nobody else can read or change them, the Owner included
    expect(await listMyNotes(db, t.owner, t.orgId)).toEqual([]);
    expect(await code(getMyNote(db, t.owner, t.orgId, a))).toBe("NOT_FOUND");
    expect(await code(saveMyNote(db, t.owner, t.orgId, a, { title: "x", body: "" }))).toBe(
      "NOT_FOUND",
    );
    expect(await code(deleteMyNote(db, t.owner, t.orgId, a))).toBe("NOT_FOUND");

    await deleteMyNote(db, t.admin, t.orgId, a);
    expect((await listMyNotes(db, t.admin, t.orgId)).map((n) => n.id)).toEqual([b]);
  });
});
