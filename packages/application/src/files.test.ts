import { auditEvents, createDb, files, withTenant, type Db } from "@obd/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MemoryFileStore } from "./file-store";
import { deleteFile, getStorageUsage, listFiles, readFile, uploadFile } from "./files";
import { createEntry } from "./finance";
import type { Actor } from "./organizations";
import { addProjectMember, createProject } from "./projects";
import { code, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;
const pdf = (text = "receipt") => new TextEncoder().encode(`%PDF-1.7 ${text}`);

describe.skipIf(!url)("files", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  async function setup() {
    const t = await makeTeam(db, "admin", "member", "viewer", "finance_manager");
    const store = new MemoryFileStore();
    const project = await createProject(db, t.owner, t.orgId, { name: "Website" });
    await addProjectMember(db, t.owner, t.orgId, project.id, t.member.userId);
    await addProjectMember(db, t.owner, t.orgId, project.id, t.viewer.userId);
    const onProject = { ownerType: "project", ownerId: project.id };
    const upload = (who: Actor, name = "receipt.pdf", bytes = pdf(), on: object = onProject) =>
      uploadFile(db, store, who, t.orgId, { ...on, name, bytes });
    const list = (who: Actor, on: object = onProject) => listFiles(db, who, t.orgId, on);
    return { ...t, store, project, onProject, upload, list };
  }

  it("stores a file on a project, lists it and gives the bytes back", async () => {
    const t = await setup();
    const { id } = await t.upload(t.owner, "C:\\scans\\Bill May.pdf", pdf("May"));
    const l = await t.list(t.owner);
    expect(l.canUpload).toBe(true);
    expect(l.files).toEqual([
      expect.objectContaining({
        id,
        name: "Bill May.pdf",
        contentType: "application/pdf",
        canDelete: true,
      }),
    ]);
    expect(l.files[0]!.sizeBytes).toBe(pdf("May").length);
    expect([...t.store.objects.keys()]).toEqual([`org/${t.orgId}/${id}`]); // stored under the business's prefix
    const f = await readFile(db, t.store, t.owner, t.orgId, id);
    expect([f.name, new TextDecoder().decode(f.bytes)]).toEqual(["Bill May.pdf", "%PDF-1.7 May"]);
    const [event] = await withTenant(db, { orgId: t.orgId, userId: t.owner.userId }, (tx) =>
      tx.select().from(auditEvents).where(eq(auditEvents.entityId, id)),
    );
    expect(event?.action).toBe("file.uploaded");
  });

  it("refuses wrong types, fakes, unknown records and other businesses", async () => {
    const t = await setup();
    const other = await makeTeam(db);
    expect(await code(t.upload(t.owner, "tool.exe", new TextEncoder().encode("MZ")))).toBe(
      "VALIDATION",
    );
    expect(
      await code(t.upload(t.owner, "fake.pdf", new TextEncoder().encode("MZ not a pdf"))),
    ).toBe("VALIDATION");
    expect(
      await code(
        t.upload(t.owner, "x.pdf", pdf(), { ownerType: "invoice", ownerId: t.project.id }),
      ),
    ).toBe("VALIDATION");
    expect(
      await code(
        t.upload(t.owner, "x.pdf", pdf(), { ownerType: "project", ownerId: crypto.randomUUID() }),
      ),
    ).toBe("NOT_FOUND");
    // another business can't attach to, list or read this business's things
    expect(
      await code(
        uploadFile(db, t.store, other.owner, other.orgId, {
          ...t.onProject,
          name: "a.pdf",
          bytes: pdf(),
        }),
      ),
    ).toBe("NOT_FOUND");
    const { id } = await t.upload(t.owner);
    expect(await code(readFile(db, t.store, other.owner, other.orgId, id))).toBe("NOT_FOUND");
    expect(t.store.objects.size).toBe(1); // nothing stored for the refused uploads
  });

  it("follows the roles: on the project you can upload; delete is your own unless Owner/Admin", async () => {
    const t = await setup();
    const ownersFile = await t.upload(t.owner, "owner.pdf");
    const membersFile = await t.upload(t.member, "member.pdf");
    expect(await code(t.upload(t.viewer, "viewer.pdf"))).toBe("FORBIDDEN"); // Viewers can't upload
    expect((await t.list(t.viewer)).files.map((f) => f.name)).toEqual(["owner.pdf", "member.pdf"]); // but can see

    const memberView = await t.list(t.member);
    expect(memberView.files.map((f) => [f.name, f.canDelete])).toEqual([
      ["owner.pdf", false],
      ["member.pdf", true],
    ]);
    expect(await code(deleteFile(db, t.store, t.member, t.orgId, ownersFile.id))).toBe("FORBIDDEN");
    expect(await code(deleteFile(db, t.store, t.member, t.orgId, membersFile.id))).toBe("OK");
    expect(await code(deleteFile(db, t.store, t.admin, t.orgId, ownersFile.id))).toBe("OK"); // Admin: any file
    expect(t.store.objects.size).toBe(0); // the bytes go too
    expect((await t.list(t.owner)).files).toEqual([]);
  });

  it("hides files on projects you're not on", async () => {
    const t = await setup();
    const secret = await createProject(db, t.owner, t.orgId, { name: "Secret" });
    const on = { ownerType: "project", ownerId: secret.id };
    const { id } = await t.upload(t.owner, "plan.pdf", pdf(), on);
    expect(await code(t.list(t.member, on))).toBe("NOT_FOUND");
    expect(await code(readFile(db, t.store, t.member, t.orgId, id))).toBe("NOT_FOUND");
    expect(await code(t.upload(t.member, "mine.pdf", pdf(), on))).toBe("NOT_FOUND");
  });

  it("attaches receipts to expenses for the people who can see the expense", async () => {
    const t = await setup();
    const expense = await createEntry(db, t.owner, t.orgId, "expense", {
      entryDate: "2026-11-20",
      amount: "1,500",
      description: "Taxi",
    });
    const on = { ownerType: "finance_entry", ownerId: expense.id };
    const { id } = await t.upload(
      t.finance_manager,
      "taxi.jpg",
      new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]),
      on,
    );
    expect((await t.list(t.owner, on)).files.map((f) => [f.name, f.contentType])).toEqual([
      ["taxi.jpg", "image/jpeg"],
    ]);
    expect(await code(t.list(t.member, on))).toBe("FORBIDDEN"); // Members can't see expenses at all
    expect(await code(readFile(db, t.store, t.member, t.orgId, id))).toBe("FORBIDDEN");
  });

  it("keeps the business under its storage limit, and leaves nothing behind if storage fails", async () => {
    const t = await setup();
    // fill the business to 1022 MB with records, without real bytes: 255 of 4 MB (the file size limit)
    // and one of 2 MB, so a full-size upload no longer fits but a small one does
    const mb = 1024 * 1024;
    const sizes = [...Array.from({ length: 255 }, () => 4 * mb), 2 * mb];
    await withTenant(db, { orgId: t.orgId, userId: t.owner.userId }, (tx) =>
      tx.insert(files).values(
        sizes.map((size, i) => ({
          orgId: t.orgId,
          ownerType: "project",
          ownerId: t.project.id,
          name: `filler-${i}.pdf`,
          contentType: "application/pdf",
          sizeBytes: size,
          storageKey: `org/${t.orgId}/filler-${i}`,
          uploadedBy: t.owner.userId,
        })),
      ),
    );
    const usage = await getStorageUsage(db, t.owner, t.orgId);
    expect([usage.usedBytes, usage.limitBytes]).toEqual([1022 * mb, 2 ** 30]);
    const nearlyFull = new Uint8Array(4 * mb);
    nearlyFull.set(pdf());
    expect(await code(t.upload(t.owner, "big.pdf", nearlyFull))).toBe("CONFLICT"); // 1022 MB + 4 MB > 1024 MB
    expect(await code(t.upload(t.owner, "small.pdf"))).toBe("OK"); // a small one still fits

    const before = (await t.list(t.owner)).files.length;
    t.store.failNextPut = true;
    expect(await code(t.upload(t.owner, "lost.pdf"))).toMatch(/storage unavailable/);
    expect((await t.list(t.owner)).files.length).toBe(before); // the row was rolled back
    // storage use is for the Owner and Admin (roles sheet: file.quota.read)
    expect(await code(getStorageUsage(db, t.admin, t.orgId))).toBe("OK");
    expect(await code(getStorageUsage(db, t.member, t.orgId))).toBe("FORBIDDEN");
  });
});
