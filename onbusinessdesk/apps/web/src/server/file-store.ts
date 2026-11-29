import "server-only";
import type { FileStore } from "@obd/application";
import { AwsClient } from "aws4fetch";

/**
 * Supabase Storage through its S3 connection (Project Settings → Storage → S3 connection).
 * The access key works on storage only (not the database) and stays on the server: it is never
 * sent to the browser. Every request is signed (AWS Signature v4) by aws4fetch.
 * The app checks who may see a file BEFORE it reads or writes anything here.
 */
class S3FileStore implements FileStore {
  constructor(
    private readonly client: AwsClient,
    private readonly bucketUrl: string, // https://<ref>.supabase.co/storage/v1/s3/<bucket>
  ) {}

  private url(key: string) {
    return `${this.bucketUrl}/${key.split("/").map(encodeURIComponent).join("/")}`;
  }

  async put(key: string, bytes: Uint8Array, contentType: string) {
    const res = await this.client.fetch(this.url(key), {
      method: "PUT",
      body: new Blob([bytes.slice()]), // a copy with its own ArrayBuffer, which fetch accepts
      headers: { "content-type": contentType },
    });
    if (!res.ok) throw new Error(`File storage refused the upload (${res.status})`);
  }

  async get(key: string) {
    const res = await this.client.fetch(this.url(key));
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`File storage refused the download (${res.status})`);
    return new Uint8Array(await res.arrayBuffer());
  }

  async delete(key: string) {
    const res = await this.client.fetch(this.url(key), { method: "DELETE" });
    if (!res.ok && res.status !== 404)
      throw new Error(`File storage refused the delete (${res.status})`);
  }
}

const NAMES = [
  "STORAGE_S3_ENDPOINT",
  "STORAGE_S3_REGION",
  "STORAGE_S3_ACCESS_KEY_ID",
  "STORAGE_S3_SECRET_ACCESS_KEY",
  "STORAGE_BUCKET",
] as const;

const g = globalThis as unknown as { __obdFiles?: FileStore | null };

/** The file store, or null when storage isn't set up yet (the pages then say uploads are off). */
export function getFileStore(): FileStore | null {
  if (g.__obdFiles !== undefined) return g.__obdFiles;
  const env = Object.fromEntries(NAMES.map((n) => [n, process.env[n]]));
  if (NAMES.some((n) => !env[n])) return (g.__obdFiles = null);
  const client = new AwsClient({
    accessKeyId: env.STORAGE_S3_ACCESS_KEY_ID!,
    secretAccessKey: env.STORAGE_S3_SECRET_ACCESS_KEY!,
    region: env.STORAGE_S3_REGION!,
    service: "s3",
  });
  const bucketUrl = `${env.STORAGE_S3_ENDPOINT!.replace(/\/$/, "")}/${env.STORAGE_BUCKET}`;
  return (g.__obdFiles = new S3FileStore(client, bucketUrl));
}

export { S3FileStore as _S3FileStoreForTesting };
