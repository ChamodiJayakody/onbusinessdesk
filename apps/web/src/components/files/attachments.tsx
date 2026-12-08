import { AppError, listFiles, type FileOwnerType } from "@obd/application";
import { formatBytes } from "@obd/domain";
import {
  FileImage,
  FileSpreadsheet,
  FileText,
  Paperclip,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { deleteFileAction } from "@/app/dashboard/files/actions";
import { TintCard } from "@/components/home/tint-card";
import { getDb } from "@/server/db";
import { getFileStore } from "@/server/file-store";
import type { Actor } from "@obd/application";
import { UploadForm } from "./upload-form";

const iconFor = (contentType: string): LucideIcon =>
  contentType.startsWith("image/")
    ? FileImage
    : contentType.includes("sheet") || contentType === "text/csv"
      ? FileSpreadsheet
      : FileText;

const shortDate = (d: Date) =>
  d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Colombo",
  });

/**
 * The "Files" card for a project or an income/expense record. It shows nothing at all to
 * someone who may not see files there.
 */
export async function Attachments({
  actor,
  orgId,
  ownerType,
  ownerId,
  back,
  title = "Files",
}: {
  actor: Actor;
  orgId: string;
  ownerType: FileOwnerType;
  ownerId: string;
  back: string; // this page's path, refreshed after an upload or delete
  title?: string;
}) {
  const list = await listFiles(getDb(), actor, orgId, { ownerType, ownerId }).catch((e) => {
    if (e instanceof AppError) return null;
    throw e;
  });
  if (!list) return null;
  const storageReady = getFileStore() !== null;

  return (
    <TintCard tint="teal" icon={Paperclip} title={title}>
      {list.files.length === 0 ? (
        <p className="pb-3 text-sm text-muted-foreground">No files yet.</p>
      ) : (
        <ul className="mb-3 grid gap-1.5">
          {list.files.map((f) => {
            const Icon = iconFor(f.contentType);
            return (
              <li
                key={f.id}
                className="flex items-center gap-3 rounded-md border bg-card px-3 py-2"
              >
                {storageReady && f.contentType.startsWith("image/") ? (
                  // a small picture of the photo itself; opens full size in a new tab
                  <a
                    href={`/dashboard/files/${f.id}`}
                    target="_blank"
                    rel="noopener"
                    className="shrink-0"
                    aria-label={`Open ${f.name}`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- a private file */}
                    <img
                      src={`/dashboard/files/${f.id}`}
                      alt=""
                      loading="lazy"
                      className="size-12 rounded-md border bg-muted object-cover"
                    />
                  </a>
                ) : (
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-[#e3f6f4] text-[#0f6e65]">
                    <Icon className="size-[18px]" aria-hidden />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  {storageReady ? (
                    <a
                      href={`/dashboard/files/${f.id}`}
                      target="_blank"
                      rel="noopener"
                      className="block truncate text-sm font-semibold hover:text-primary hover:underline"
                    >
                      {f.name}
                    </a>
                  ) : (
                    <span className="block truncate text-sm font-semibold">{f.name}</span>
                  )}
                  <span className="block truncate text-xs text-muted-foreground">
                    {formatBytes(f.sizeBytes)} · {f.uploadedByName} · {shortDate(f.createdAt)}
                  </span>
                </span>
                {f.canDelete && storageReady && (
                  <form action={deleteFileAction}>
                    <input type="hidden" name="fileId" value={f.id} />
                    <input type="hidden" name="back" value={back} />
                    <button
                      type="submit"
                      aria-label={`Delete ${f.name}`}
                      title="Delete"
                      className="flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-[#fff0f0] hover:text-destructive"
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {list.canUpload &&
        (storageReady ? (
          <UploadForm ownerType={ownerType} ownerId={ownerId} back={back} />
        ) : (
          <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
            File uploads aren&apos;t set up yet (see STORAGE_* in apps/web/.env.example).
          </p>
        ))}
    </TintCard>
  );
}
