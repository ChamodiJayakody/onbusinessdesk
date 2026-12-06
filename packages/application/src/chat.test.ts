import { createDb, type Db } from "@obd/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  chatOverview,
  deleteChatMessage,
  editChatMessage,
  getChatMessages,
  openChat,
  postChatMessage,
} from "./chat";
import { addProjectMember, createProject, setProjectArchived } from "./projects";
import { code, makeTeam } from "./test-helpers";
import { loadWorkspace } from "./workspace";

const url = process.env.DATABASE_URL_APP;

describe.skipIf(!url)("chat", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  async function setup() {
    const t = await makeTeam(db, "admin", "member", "viewer");
    const project = await createProject(db, t.owner, t.orgId, { name: "Website" });
    const secret = await createProject(db, t.owner, t.orgId, { name: "Secret" });
    await addProjectMember(db, t.owner, t.orgId, project.id, t.member.userId);
    await addProjectMember(db, t.owner, t.orgId, project.id, t.viewer.userId);
    return { ...t, project, secret };
  }

  it("talks in General, counts unread messages and edits or deletes them", async () => {
    const t = await setup();
    const room = await openChat(db, t.owner, t.orgId, "general");
    expect(room).toMatchObject({ kind: "general", title: "General", canPost: true });
    // the same room for everyone
    expect((await openChat(db, t.member, t.orgId, "general")).id).toBe(room.id);

    const first = await postChatMessage(db, t.owner, t.orgId, room.id, "  Hello team  ");
    await postChatMessage(db, t.owner, t.orgId, room.id, "Stand-up at 9:30");
    let w = await loadWorkspace(db, t.member, t.orgId);
    expect(w.unreadChat).toBe(2);
    expect((await loadWorkspace(db, t.owner, t.orgId)).unreadChat).toBe(0); // own messages

    const read = await getChatMessages(db, t.member, t.orgId, room.id);
    expect(read.messages.map((m) => m.body)).toEqual(["Hello team", "Stand-up at 9:30"]);
    expect(read.messages[0]).toMatchObject({ mine: false, canDelete: false });
    w = await loadWorkspace(db, t.member, t.orgId);
    expect(w.unreadChat).toBe(0); // reading marks it read

    // only changes since the last look come back
    await editChatMessage(db, t.owner, t.orgId, first.id, "Hello everyone");
    const changed = await getChatMessages(db, t.member, t.orgId, room.id, {
      since: new Date(Date.now() - 1000).toISOString(),
    });
    expect(changed.messages.map((m) => m.body)).toContain("Hello everyone");

    // editing someone else's message is refused; Admins may delete it
    expect(await code(editChatMessage(db, t.member, t.orgId, first.id, "Nope"))).toBe("FORBIDDEN");
    expect(await code(deleteChatMessage(db, t.member, t.orgId, first.id))).toBe("FORBIDDEN");
    await deleteChatMessage(db, t.admin, t.orgId, first.id);
    const after = await getChatMessages(db, t.member, t.orgId, room.id);
    expect(after.messages[0]).toMatchObject({ deleted: true, body: null });

    expect(await code(postChatMessage(db, t.owner, t.orgId, room.id, "   "))).toBe("VALIDATION");
  });

  it("keeps project rooms to the project's people", async () => {
    const t = await setup();
    const room = await openChat(db, t.member, t.orgId, `p-${t.project.id}`);
    expect(room).toMatchObject({ kind: "project", title: "Website", canPost: true });
    await postChatMessage(db, t.member, t.orgId, room.id, "Home page is ready for review");

    // the viewer can read the room but not write in it
    const viewerRoom = await openChat(db, t.viewer, t.orgId, `p-${t.project.id}`);
    expect(viewerRoom.canPost).toBe(false);
    expect((await getChatMessages(db, t.viewer, t.orgId, room.id)).messages).toHaveLength(1);
    expect(await code(postChatMessage(db, t.viewer, t.orgId, room.id, "Hi"))).toBe("FORBIDDEN");

    // someone not on the project can't open it or read it
    expect(await code(openChat(db, t.member, t.orgId, `p-${t.secret.id}`))).toBe("NOT_FOUND");
    const secretRoom = await openChat(db, t.owner, t.orgId, `p-${t.secret.id}`);
    expect(await code(getChatMessages(db, t.member, t.orgId, secretRoom.id))).toBe("NOT_FOUND");

    const overview = await chatOverview(db, t.owner, t.orgId);
    expect(overview.projects.map((p) => p.title)).toEqual(["Website", "Secret"]); // recent first
    expect(overview.projects[0]).toMatchObject({
      unread: 1,
      preview: "Home page is ready for review",
    });
    expect((await chatOverview(db, t.member, t.orgId)).projects.map((p) => p.title)).toEqual([
      "Website",
    ]);

    // archived projects' rooms are read-only
    await setProjectArchived(db, t.owner, t.orgId, t.project.id, true);
    expect(await code(postChatMessage(db, t.member, t.orgId, room.id, "Still here?"))).toBe(
      "FORBIDDEN",
    );
  });

  it("sends direct messages between two people only", async () => {
    const t = await setup();
    const room = await openChat(db, t.member, t.orgId, `dm-${t.owner.userId}`);
    expect(room.kind).toBe("direct");
    // the other side opens the same conversation
    expect((await openChat(db, t.owner, t.orgId, `dm-${t.member.userId}`)).id).toBe(room.id);
    await postChatMessage(db, t.member, t.orgId, room.id, "Can I leave early today?");

    expect(await code(getChatMessages(db, t.admin, t.orgId, room.id))).toBe("NOT_FOUND");
    expect(await code(openChat(db, t.member, t.orgId, `dm-${t.member.userId}`))).toBe("VALIDATION");
    expect(
      await code(openChat(db, t.member, t.orgId, "dm-11111111-2222-4333-8444-555555555555")),
    ).toBe("NOT_FOUND");
    expect(await code(openChat(db, t.member, t.orgId, "nonsense"))).toBe("NOT_FOUND");

    const owner = await chatOverview(db, t.owner, t.orgId);
    expect(owner.directs).toHaveLength(1);
    expect(owner.directs[0]).toMatchObject({ unread: 1, key: `dm-${t.member.userId}` });
    expect(owner.unreadTotal).toBe(1);
    expect(owner.people.map((p) => p.userId)).not.toContain(t.owner.userId);
  });
});
