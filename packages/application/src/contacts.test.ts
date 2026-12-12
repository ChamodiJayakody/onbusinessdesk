import { createDb, type Db } from "@obd/db";
import { PROJECT_COLORS } from "@obd/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createContact,
  getContact,
  getContactLogo,
  listContacts,
  setContactLogo,
} from "./contacts";
import { createProject, getProject, setProjectArchived, updateProjectRow } from "./projects";
import { code, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;

/** A minimal PNG header of the given size: enough for the server's size check. */
function png(size: number): string {
  const bytes = Buffer.alloc(40);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes, 0);
  bytes.write("IHDR", 12, "ascii");
  bytes.writeUInt32BE(size, 16);
  bytes.writeUInt32BE(size, 20);
  return `data:image/png;base64,${bytes.toString("base64")}`;
}

describe.skipIf(!url)("client colours and logos", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  it("gives each new project the least-used colour, and the client takes it", async () => {
    const t = await makeTeam(db);
    const client = await createContact(db, t.owner, t.orgId, { name: "Ruhuna Books" });
    const a = await createProject(db, t.owner, t.orgId, { name: "Shop", clientId: client.id });
    const b = await createProject(db, t.owner, t.orgId, { name: "Second" });
    expect((await getProject(db, t.owner, t.orgId, a.id)).color).toBe(PROJECT_COLORS[0].hex);
    expect((await getProject(db, t.owner, t.orgId, b.id)).color).toBe(PROJECT_COLORS[1].hex);
    expect((await getContact(db, t.owner, t.orgId, client.id)).color).toBe(PROJECT_COLORS[0].hex);

    await updateProjectRow(db, t.owner, t.orgId, a.id, { color: PROJECT_COLORS[4].hex });
    expect((await getContact(db, t.owner, t.orgId, client.id)).color).toBe(PROJECT_COLORS[4].hex);
    expect(await code(updateProjectRow(db, t.owner, t.orgId, a.id, { color: "#ABCDEF" }))).toBe(
      "VALIDATION",
    );

    // an archived project no longer colours its client
    await setProjectArchived(db, t.owner, t.orgId, a.id, true);
    expect((await getContact(db, t.owner, t.orgId, client.id)).color).toBeNull();
  });

  it("keeps a client's logo for people who can see the client", async () => {
    const t = await makeTeam(db, "viewer");
    const c = await createContact(db, t.owner, t.orgId, { name: "Logo client" });
    expect(c.logoVersion).toBeNull();
    const logo = png(256);
    await setContactLogo(db, t.owner, t.orgId, c.id, logo);
    expect((await listContacts(db, t.owner, t.orgId))[0]?.logoVersion).not.toBeNull();
    expect(await getContactLogo(db, t.owner, t.orgId, c.id)).toBe(logo);
    expect(await code(setContactLogo(db, t.viewer, t.orgId, c.id, logo))).toBe("FORBIDDEN");
    expect(
      await code(setContactLogo(db, t.owner, t.orgId, c.id, "data:text/plain;base64,AA")),
    ).toBe("VALIDATION");
    await setContactLogo(db, t.owner, t.orgId, c.id, null);
    expect(await getContactLogo(db, t.owner, t.orgId, c.id)).toBeNull();
  });
});
