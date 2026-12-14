import { createDb, type Db } from "@obd/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setMyAvatar } from "./profile";
import { getTeamPhoto, memberPhotoState, setMemberPhoto, teamPhotoVersions } from "./team-photos";
import { code, makeTeam, person } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;

/** A minimal PNG header of the given size: enough for the server's size check. */
function png(size: number, tag = 0): string {
  const bytes = Buffer.alloc(40);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes, 0);
  bytes.write("IHDR", 12, "ascii");
  bytes.writeUInt32BE(size, 16);
  bytes.writeUInt32BE(size, 20);
  bytes[39] = tag;
  return `data:image/png;base64,${bytes.toString("base64")}`;
}

describe.skipIf(!url)("team photos", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  it("lets the business add a photo, and the person's own photo wins", async () => {
    const t = await makeTeam(db, "admin", "member");
    expect(await teamPhotoVersions(db, t.member, t.orgId)).toEqual({});
    expect(await getTeamPhoto(db, t.member, t.orgId, t.admin.userId)).toBeNull();

    // only people who manage roles can add one, and it must be a real 256 x 256 photo
    expect(await code(setMemberPhoto(db, t.member, t.orgId, t.admin.userId, png(256)))).toBe(
      "FORBIDDEN",
    );
    expect(await code(setMemberPhoto(db, t.owner, t.orgId, t.member.userId, png(100)))).toBe(
      "VALIDATION",
    );
    expect(await code(setMemberPhoto(db, t.owner, t.orgId, person("x").userId, png(256)))).toBe(
      "NOT_FOUND",
    );

    const business = png(256, 1);
    await setMemberPhoto(db, t.owner, t.orgId, t.member.userId, business);
    const v1 = await teamPhotoVersions(db, t.admin, t.orgId);
    expect(Object.keys(v1)).toEqual([t.member.userId]);
    expect(await getTeamPhoto(db, t.admin, t.orgId, t.member.userId)).toBe(business);
    expect(await memberPhotoState(db, t.owner, t.orgId, t.member.userId)).toEqual({
      ownPhoto: false,
      businessPhoto: true,
    });

    // their own photo is shown instead, with a new version
    const own = png(256, 2);
    await setMyAvatar(db, t.member, own);
    expect(await getTeamPhoto(db, t.owner, t.orgId, t.member.userId)).toBe(own);
    expect((await teamPhotoVersions(db, t.owner, t.orgId))[t.member.userId]).not.toBe(
      v1[t.member.userId],
    );

    // removing their own brings the business's back; removing both shows initials
    await setMyAvatar(db, t.member, null);
    expect(await getTeamPhoto(db, t.owner, t.orgId, t.member.userId)).toBe(business);
    await setMemberPhoto(db, t.admin, t.orgId, t.member.userId, null);
    expect(await teamPhotoVersions(db, t.owner, t.orgId)).toEqual({});

    // someone from another business can't see this team's photos
    await setMemberPhoto(db, t.owner, t.orgId, t.member.userId, business);
    const other = await makeTeam(db);
    expect(await getTeamPhoto(db, other.owner, other.orgId, t.member.userId)).toBeNull();
  });
});
