import { createDb, type Db } from "@obd/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createOrganization } from "./organizations";
import { getMyName, getMyProfile, updateMyProfile } from "./profile";
import { code, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;

describe.skipIf(!url)("my profile", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  it("lists my businesses with my role in each, oldest first", async () => {
    const t = await makeTeam(db, "member");
    await createOrganization(db, t.member, { name: "My Side Shop" });
    const p = await getMyProfile(db, t.member);
    expect(p.email).toBe(t.member.email);
    expect(p.fullName).toBeNull();
    expect(p.businesses.map((b) => b.roleKey)).toEqual(["member", "owner"]);
    expect(p.businesses[1]!.name).toBe("My Side Shop");
    expect(p.memberSince).toBeInstanceOf(Date);
  });

  it("changes my name, and clears it when left empty", async () => {
    const t = await makeTeam(db);
    await updateMyProfile(db, t.owner, { fullName: "  Chamodi Jayakody " });
    expect((await getMyProfile(db, t.owner)).fullName).toBe("Chamodi Jayakody");
    expect(await getMyName(db, t.owner)).toBe("Chamodi Jayakody");
    await updateMyProfile(db, t.owner, { fullName: "" });
    expect((await getMyProfile(db, t.owner)).fullName).toBeNull();
    expect(await code(updateMyProfile(db, t.owner, { fullName: "C" }))).toBe("VALIDATION");
    expect(await code(updateMyProfile(db, t.owner, { fullName: "x".repeat(81) }))).toBe(
      "VALIDATION",
    );
  });

  it("only ever touches my own record", async () => {
    const a = await makeTeam(db);
    const b = await makeTeam(db);
    await updateMyProfile(db, a.owner, { fullName: "Person A" });
    const pb = await getMyProfile(db, b.owner);
    expect(pb.fullName).toBeNull();
    expect(pb.businesses.map((x) => x.id)).toEqual([b.orgId]); // never A's business
  });
});
