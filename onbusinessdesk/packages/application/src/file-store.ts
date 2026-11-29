/**
 * Where file bytes are kept. The application only talks to this interface (a "port"):
 *  - the web app plugs in Supabase Storage through its S3 connection (apps/web/src/server/file-store.ts)
 *  - tests plug in MemoryFileStore below
 * Keys look like "org/<orgId>/<fileId>", so each business's files sit under their own prefix.
 */
export interface FileStore {
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  /** The file's bytes, or null if there's no such object. */
  get(key: string): Promise<Uint8Array | null>;
  delete(key: string): Promise<void>;
}

export class MemoryFileStore implements FileStore {
  readonly objects = new Map<string, { bytes: Uint8Array; contentType: string }>();
  failNextPut = false; // lets a test simulate storage being down

  async put(key: string, bytes: Uint8Array, contentType: string) {
    if (this.failNextPut) {
      this.failNextPut = false;
      throw new Error("storage unavailable");
    }
    this.objects.set(key, { bytes, contentType });
  }
  async get(key: string) {
    return this.objects.get(key)?.bytes ?? null;
  }
  async delete(key: string) {
    this.objects.delete(key);
  }
}
