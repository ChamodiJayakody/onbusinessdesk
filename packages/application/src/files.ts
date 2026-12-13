import {
  auditEvents,
  files,
  financeEntries,
  organizations,
  users,
  withTenant,
  type Db,
  type Tx,
} from "@obd/db";
import {
  checkFile,
  cleanFileName,
  FileRuleError,
  resolveScope,
  storageLimitFor,
  type PermissionKey,
} from "@obd/domain";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { AUTHZ_OPTIONS, loadMember } from "./authorization";
import { assertDealVisible } from "./deals";
import { AppError } from "./errors";
import { loadEntry, type EntryKind } from "./finance";
import { isUuid, parseInput } from "./input";
import type { Actor } from "./organizations";
import type { FileStore } from "./file-store";
import { authorizeProject } from "./project-access";

/**
 * Files attached to a project, a deal or an income/expense record.
 * Who may do what (roles sheet): most roles have LINKED = only on things they can already see;
 * delete is ALL for Owner/Admin and OWN (files you uploaded) for others.
 * So every action first checks the person can see the file's owner, then the file permission.
 */

export const FILE_OWNER_TYPES = ["project", "finance_entry", "deal"] as const;
export type FileOwnerType = (typeof FILE_OWNER_TYPES)[number];

const owner = z.object({
  ownerType: z.enum(FILE_OWNER_TYPES, "Unknown kind of record"),
  ownerId: z.uuid("Unknown record"),
});
const FORBIDDEN = () => new AppError("FORBIDDEN", "You don't have permission to do that.");
const NOT_FOUND = () => new AppError("NOT_FOUND", "File not found.");

/** Throws "not found" unless the person can see the record the file is attached to. */
async function checkOwnerVisible(
  tx: Tx,
  actor: Actor,
  orgId: string,
  type: FileOwnerType,
  id: string,
) {
  if (type === "project") {
    await authorizeProject(tx, actor, orgId, id, "project.project.read");
    return;
  }
  if (type === "deal") {
    await assertDealVisible(tx, actor, orgId, id);
    return;
  }
  const [entry] = await tx
    .select({ kind: financeEntries.kind })
    .from(financeEntries)
    .where(and(eq(financeEntries.id, id), eq(financeEntries.orgId, orgId)));
  if (!entry) throw new AppError("NOT_FOUND", "Record not found.");
  await loadEntry(tx, actor, orgId, entry.kind as EntryKind, id);
}

/** The person's scope for a file permission, or null. LINKED is satisfied once the owner is visible. */
async function fileScope(tx: Tx, actor: Actor, orgId: string, permission: PermissionKey) {
  const member = await loadMember(tx, actor, orgId);
  if (!member) throw FORBIDDEN();
  return resolveScope(member.roleKey, permission, member.grants, AUTHZ_OPTIONS);
}
const mayDelete = (scope: string | null, uploadedBy: string, actor: Actor) =>
  scope === "ALL" || scope === "LINKED" || (scope === "OWN" && uploadedBy === actor.userId);

export async function storageUsed(tx: Tx, orgId: string) {
  const [row] = await tx
    .select({ used: sql<string>`coalesce(sum(${files.sizeBytes}), 0)::text` })
    .from(files)
    .where(eq(files.orgId, orgId));
  return Number(row?.used ?? 0);
}

// ---------- read ----------

export type FileRow = {
  id: string;
  name: string;
  contentType: string;
  sizeBytes: number;
  uploadedByName: string;
  createdAt: Date;
  canDelete: boolean;
};

export type FileList = { files: FileRow[]; canUpload: boolean };

export async function listFiles(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
): Promise<FileList> {
  const { ownerType, ownerId } = parseInput(owner, input);
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const readScope = await fileScope(tx, actor, orgId, "file.file.read");
    if (!readScope) throw FORBIDDEN();
    await checkOwnerVisible(tx, actor, orgId, ownerType, ownerId);
    const [uploadScope, deleteScope] = await Promise.all([
      fileScope(tx, actor, orgId, "file.file.upload"),
      fileScope(tx, actor, orgId, "file.file.delete"),
    ]);
    const rows = await tx
      .select({
        id: files.id,
        name: files.name,
        contentType: files.contentType,
        sizeBytes: files.sizeBytes,
        uploadedBy: files.uploadedBy,
        uploadedByName: sql<string>`coalesce(${users.fullName}, ${users.email}, 'Former member')`,
        createdAt: files.createdAt,
      })
      .from(files)
      .leftJoin(users, eq(users.id, files.uploadedBy))
      .where(
        and(eq(files.orgId, orgId), eq(files.ownerType, ownerType), eq(files.ownerId, ownerId)),
      )
      .orderBy(asc(files.createdAt));
    return {
      canUpload: Boolean(uploadScope),
      files: rows.map(({ uploadedBy, ...f }) => ({
        ...f,
        canDelete: mayDelete(deleteScope, uploadedBy, actor),
      })),
    };
  });
}

/** For the download route: the file's details and bytes, after the same checks as listing. */
export async function readFile(
  db: Db,
  store: FileStore,
  actor: Actor,
  orgId: string,
  fileId: string,
): Promise<{ name: string; contentType: string; bytes: Uint8Array }> {
  const file = await withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    if (!(await fileScope(tx, actor, orgId, "file.file.read"))) throw FORBIDDEN();
    const [f] = isUuid(fileId)
      ? await tx
          .select()
          .from(files)
          .where(and(eq(files.id, fileId), eq(files.orgId, orgId)))
      : [];
    if (!f) throw NOT_FOUND();
    await checkOwnerVisible(tx, actor, orgId, f.ownerType as FileOwnerType, f.ownerId);
    return f;
  });
  const bytes = await store.get(file.storageKey);
  if (!bytes) throw new AppError("NOT_FOUND", "The file is missing from storage.");
  return { name: file.name, contentType: file.contentType, bytes };
}

export type StorageUsage = { usedBytes: number; limitBytes: number };

export async function getStorageUsage(db: Db, actor: Actor, orgId: string): Promise<StorageUsage> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    if (!(await fileScope(tx, actor, orgId, "file.quota.read"))) throw FORBIDDEN();
    const [org] = await tx
      .select({ plan: organizations.planKey })
      .from(organizations)
      .where(eq(organizations.id, orgId));
    return {
      usedBytes: await storageUsed(tx, orgId),
      limitBytes: storageLimitFor(org?.plan ?? "starter"),
    };
  });
}

// ---------- change ----------

export const uploadInput = owner.extend({
  name: z.string().min(1, "Choose a file"),
  bytes: z.instanceof(Uint8Array, { message: "Choose a file" }),
});

/**
 * Checks the file, then stores it. The business's row is locked while the storage total is
 * checked, so two uploads at the same moment can't together go over the plan's limit.
 * The row is written first and the bytes second, in one transaction: if storage fails,
 * the row is rolled back and nothing is left half-done.
 */
export async function uploadFile(
  db: Db,
  store: FileStore,
  actor: Actor,
  orgId: string,
  input: unknown,
): Promise<{ id: string }> {
  const data = parseInput(uploadInput, input);
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    if (!(await fileScope(tx, actor, orgId, "file.file.upload"))) throw FORBIDDEN();
    await checkOwnerVisible(tx, actor, orgId, data.ownerType, data.ownerId);
    let type;
    try {
      type = checkFile(data.name, data.bytes);
    } catch (e) {
      if (e instanceof FileRuleError) throw new AppError("VALIDATION", e.message);
      throw e;
    }
    const name = cleanFileName(data.name);

    const [org] = await tx
      .select({ plan: organizations.planKey })
      .from(organizations)
      .where(eq(organizations.id, orgId))
      .for("update");
    const limit = storageLimitFor(org?.plan ?? "starter");
    if ((await storageUsed(tx, orgId)) + data.bytes.length > limit) {
      throw new AppError(
        "CONFLICT",
        "Your business has used all its file storage. Delete some files first.",
      );
    }

    const id = crypto.randomUUID();
    const storageKey = `org/${orgId}/${id}`;
    await tx.insert(files).values({
      id,
      orgId,
      ownerType: data.ownerType,
      ownerId: data.ownerId,
      name,
      contentType: type.mime,
      sizeBytes: data.bytes.length,
      storageKey,
      uploadedBy: actor.userId,
    });
    await audit(tx, actor, orgId, "file.uploaded", id, {
      name,
      size: data.bytes.length,
      on: `${data.ownerType}:${data.ownerId}`,
    });
    await store.put(storageKey, data.bytes, type.mime);
    return { id };
  });
}

export async function deleteFile(
  db: Db,
  store: FileStore,
  actor: Actor,
  orgId: string,
  fileId: string,
) {
  const key = await withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const scope = await fileScope(tx, actor, orgId, "file.file.delete");
    const [f] = isUuid(fileId)
      ? await tx
          .select()
          .from(files)
          .where(and(eq(files.id, fileId), eq(files.orgId, orgId)))
      : [];
    if (!f) throw NOT_FOUND();
    await checkOwnerVisible(tx, actor, orgId, f.ownerType as FileOwnerType, f.ownerId);
    if (!mayDelete(scope, f.uploadedBy, actor)) throw FORBIDDEN();
    await tx.delete(files).where(eq(files.id, fileId));
    await audit(tx, actor, orgId, "file.deleted", fileId, { name: f.name, size: f.sizeBytes });
    return f.storageKey;
  });
  // The record is gone (committed); now remove the bytes. If this fails the object is only
  // an orphan in storage that nobody can reach, never a broken link.
  await store.delete(key).catch(() => undefined);
}

async function audit(
  tx: Tx,
  actor: Actor,
  orgId: string,
  action: string,
  fileId: string,
  data: Record<string, unknown>,
) {
  await tx.insert(auditEvents).values({
    orgId,
    actorType: "user",
    actorUserId: actor.userId,
    action,
    entityType: "file",
    entityId: fileId,
    data,
  });
}
