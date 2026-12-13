import { randomUUID } from "node:crypto";
import { createDb, type Db } from "@obd/db";
import { AVAILABLE_DEPARTMENTS } from "@obd/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { updateBranding } from "./branding";
import { AppError } from "./errors";
import { createOrganization, getOrganizationForMember, listMyOrganizations } from "./organizations";

const url = process.env.DATABASE_URL_APP;

/** The departments a business can choose (the others stay on until they get pages). */
const choosable = (keys: readonly string[] | undefined) =>
  (keys ?? []).filter((k) => AVAILABLE_DEPARTMENTS.some((d) => d.key === k));

/** A minimal PNG header of the given size: enough for the server's size check. */
function logo(width: number, height: number): string {
  const bytes = Buffer.alloc(40);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes, 0);
  bytes.write("IHDR", 12, "ascii");
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return `data:image/png;base64,${bytes.toString("base64")}`;
}

describe.skipIf(!url)("business branding", () => {
  let db: Db;
  let close: () => Promise<void>;
  const owner = { userId: randomUUID(), email: `owner-${randomUUID()}@test.local` };
  const outsider = { userId: randomUUID(), email: `out-${randomUUID()}@test.local` };

  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 2 }));
  });
  afterAll(async () => {
    await close();
  });

  it("starts with the default look and every department", async () => {
    const org = await createOrganization(db, owner, { name: "Plain Co" });
    expect(org.branding).toMatchObject({ logoPng: null, primaryColor: null, secondaryColor: null });
    expect(choosable(org.branding.departments)).toEqual([
      "projects",
      "crm",
      "sales",
      "logistics",
      "people",
      "finance",
      "admin",
    ]);
    // the ones without pages yet are on too, so they appear when their pages arrive
    expect(org.branding.departments).toContain("support");
  });

  it("saves the wizard choices when the business is created", async () => {
    const org = await createOrganization(db, owner, {
      name: "Branded Co",
      logoPng: logo(256, 256),
      primaryColor: "#0a7d5a",
      secondaryColor: "#10231c",
      departments: ["finance"],
    });
    expect(org.branding.primaryColor).toBe("#0a7d5a");
    expect(choosable(org.branding.departments)).toEqual(["finance", "admin"]); // admin is always on
    const again = await getOrganizationForMember(db, owner, org.id);
    expect(again?.branding.logoPng).toBe(logo(256, 256));
    const listed = (await listMyOrganizations(db, owner)).find((o) => o.id === org.id);
    expect(listed?.branding.secondaryColor).toBe("#10231c");
  });

  it("treats empty form fields as not chosen", async () => {
    const org = await createOrganization(db, owner, {
      name: "Blank Fields Co",
      logoPng: "",
      primaryColor: "",
      secondaryColor: "",
      departments: [],
    });
    expect(org.branding.primaryColor).toBeNull();
    expect(choosable(org.branding.departments)).toEqual(["admin"]);
  });

  it("rejects a logo of the wrong size, a bad colour and nothing is created", async () => {
    const before = (await listMyOrganizations(db, owner)).length;
    await expect(
      createOrganization(db, owner, { name: "Bad Logo Co", logoPng: logo(300, 300) }),
    ).rejects.toBeInstanceOf(AppError);
    await expect(
      createOrganization(db, owner, { name: "Bad Colour Co", primaryColor: "red" }),
    ).rejects.toBeInstanceOf(AppError);
    expect((await listMyOrganizations(db, owner)).length).toBe(before);
  });

  it("lets the Owner change the branding and records it", async () => {
    const org = await createOrganization(db, owner, { name: "Change Co" });
    const next = await updateBranding(db, owner, org.id, {
      primaryColor: "#aa3355",
      secondaryColor: "#221018",
      departments: ["projects", "admin"],
    });
    expect(choosable(next.departments)).toEqual(["projects", "admin"]);
    const got = await getOrganizationForMember(db, owner, org.id);
    expect(got?.branding.primaryColor).toBe("#aa3355");
  });

  it("does not let an outsider change another business's branding", async () => {
    const org = await createOrganization(db, owner, { name: "Guarded Co" });
    await expect(
      updateBranding(db, outsider, org.id, { primaryColor: "#000000" }),
    ).rejects.toBeInstanceOf(AppError);
    const got = await getOrganizationForMember(db, owner, org.id);
    expect(got?.branding.primaryColor).toBeNull();
  });
  it("changes only what is sent: departments later keep the logo and colours", async () => {
    const org = await createOrganization(db, owner, {
      name: "Grow Co",
      logoPng: logo(256, 256),
      primaryColor: "#0a7d5a",
      departments: ["finance"],
    });
    await updateBranding(db, owner, org.id, { departments: ["finance", "projects"] });
    const got = await getOrganizationForMember(db, owner, org.id);
    expect(choosable(got?.branding.departments)).toEqual(["projects", "finance", "admin"]);
    expect(got?.branding.logoPng).toBe(logo(256, 256));
    expect(got?.branding.primaryColor).toBe("#0a7d5a");
    await updateBranding(db, owner, org.id, { logoPng: null, primaryColor: "#aa3355" });
    const after = await getOrganizationForMember(db, owner, org.id);
    expect(after?.branding.logoPng).toBeNull();
    expect(choosable(after?.branding.departments)).toEqual(["projects", "finance", "admin"]);
  });
});
