import { randomUUID } from "node:crypto";
import { createDb, type Db } from "@obd/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppError } from "./errors";
import {
  acceptInvitation,
  inviteMember,
  listPendingInvitations,
  previewInvitation,
  renewInvitationLink,
} from "./invitations";
import { createOrganization } from "./organizations";
import { getMyAvatar, getMyProfile, setMyAvatar } from "./profile";
import { loadWorkspace } from "./workspace";
import { updateDepartment } from "./departments";

const url = process.env.DATABASE_URL_APP;
const person = (name: string, fullName: string | null = null) => ({
  userId: randomUUID(),
  email: `${name}-${randomUUID().slice(0, 8)}@test.local`,
  name: fullName,
});

/** A minimal PNG header of the given size: enough for the server's size check. */
function png(size: number): string {
  const bytes = Buffer.alloc(40);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes, 0);
  bytes.write("IHDR", 12, "ascii");
  bytes.writeUInt32BE(size, 16);
  bytes.writeUInt32BE(size, 20);
  return `data:image/png;base64,${bytes.toString("base64")}`;
}

describe.skipIf(!url)("workspace, names, photos and invitation links", () => {
  let db: Db;
  let close: () => Promise<void>;

  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  it("loads my businesses and my access in the business I asked for", async () => {
    const me = person("ws", "Nimali Perera");
    const a = await createOrganization(db, me, { name: "First Co" });
    const b = await createOrganization(db, me, { name: "Second Co", primaryColor: "#0a7d5a" });
    const w = await loadWorkspace(db, me, b.id);
    expect(w.orgs.map((o) => o.name)).toEqual(["First Co", "Second Co"]);
    expect(w.org?.id).toBe(b.id);
    expect(w.org?.primaryColor).toBe("#0a7d5a");
    expect(w.access?.roleKey).toBe("owner");
    expect(w.myName).toBe("Nimali Perera"); // taken from sign-up on first use
    // no cookie, a bad one, or someone else's business: falls back to my first business
    expect((await loadWorkspace(db, me, null)).org?.id).toBe(a.id);
    expect((await loadWorkspace(db, me, "not-a-uuid")).org?.id).toBe(a.id);
    const other = await createOrganization(db, person("other"), { name: "Not Mine" });
    const w2 = await loadWorkspace(db, me, other.id);
    expect(w2.org?.id).toBe(a.id);
    expect(w2.orgs.some((o) => o.id === other.id)).toBe(false);
  });

  it("works for someone with no business yet", async () => {
    const w = await loadWorkspace(db, person("new", "Kasun"), null);
    expect(w).toMatchObject({ orgs: [], org: null, access: null, myName: "Kasun" });
  });

  it("keeps a name I set myself instead of the sign-up one", async () => {
    const me = person("keep", "From Signup");
    await createOrganization(db, me, { name: "Keep Co" });
    const again = { ...me, name: "Changed Later" };
    await createOrganization(db, again, { name: "Keep Co 2" });
    expect((await getMyProfile(db, me)).fullName).toBe("From Signup");
  });

  it("saves and removes a profile photo, and checks its size", async () => {
    const me = person("photo");
    await createOrganization(db, me, { name: "Photo Co" });
    await setMyAvatar(db, me, png(256));
    expect(await getMyAvatar(db, me)).toBe(png(256));
    const v1 = (await loadWorkspace(db, me, null)).myAvatarVersion;
    expect(v1).toMatch(/^[0-9a-f]{10}$/);
    await expect(setMyAvatar(db, me, png(300))).rejects.toBeInstanceOf(AppError);
    await setMyAvatar(db, me, null);
    expect(await getMyAvatar(db, me)).toBeNull();
    expect((await loadWorkspace(db, me, null)).myAvatarVersion).toBeNull();
  });

  it("brings the app frame's extras in the same load: photos and department names", async () => {
    const me = person("frame");
    const org = await createOrganization(db, me, { name: "Frame Co" });
    let w = await loadWorkspace(db, me, org.id);
    expect(w.teamPhotos).toEqual({});
    expect(w.runningTimer).toBeNull();
    expect(w.unreadChat).toBe(0);
    await setMyAvatar(db, me, png(256));
    await updateDepartment(db, me, org.id, "sales", { name: "Shop floor", active: "on" });
    w = await loadWorkspace(db, me, org.id);
    expect(Object.keys(w.teamPhotos)).toEqual([me.userId]);
    expect(w.teamPhotos[me.userId]).toBe(w.myAvatarVersion);
    expect(w.org?.departmentNames?.sales).toBe("Shop floor");
  });

  it("lets the admin copy an invitation link again, and make a new one", async () => {
    const owner = person("inv-owner");
    const org = await createOrganization(db, owner, { name: "Links Co" });
    const invited = person("invited");
    const { token } = await inviteMember(db, owner, org.id, {
      email: invited.email,
      roleKey: "member",
    });
    const pending = (await listPendingInvitations(db, owner, org.id)).pending;
    expect(pending[0]?.token).toBe(token);

    const { token: fresh } = await renewInvitationLink(db, owner, org.id, pending[0]!.id);
    expect(fresh).not.toBe(token);
    expect((await previewInvitation(db, invited, token)).status).toBe("invalid");
    expect((await previewInvitation(db, invited, fresh)).status).toBe("ok");

    // once accepted, the link is no longer kept
    await acceptInvitation(db, invited, fresh);
    expect((await listPendingInvitations(db, owner, org.id)).pending).toHaveLength(0);
  });

  it("does not let a member renew invitation links", async () => {
    const owner = person("inv-owner2");
    const org = await createOrganization(db, owner, { name: "Guard Co" });
    const staff = person("staff");
    const { token } = await inviteMember(db, owner, org.id, {
      email: staff.email,
      roleKey: "member",
    });
    await acceptInvitation(db, staff, token);
    const { pending } = await listPendingInvitations(db, owner, org.id);
    await inviteMember(db, owner, org.id, { email: `x-${randomUUID()}@t.lk`, roleKey: "member" });
    const id = (await listPendingInvitations(db, owner, org.id)).pending[0]!.id;
    expect(pending).toHaveLength(0);
    await expect(renewInvitationLink(db, staff, org.id, id)).rejects.toBeInstanceOf(AppError);
  });
});
