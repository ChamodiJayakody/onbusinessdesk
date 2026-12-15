"use client";

import { Paperclip, Upload } from "lucide-react";
import { useActionState, useRef, useState } from "react";
import { uploadFileAction, type UploadState } from "@/app/dashboard/files/actions";
import { Button } from "@/components/ui/button";
import { setInputFile, shrinkImage } from "@/lib/shrink-image";

const MAX = 4 * 1024 * 1024;
const ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.csv,.txt";

/** Choose a file and upload it. Size is checked here first; the server checks everything again. */
export function UploadForm({
  ownerType,
  ownerId,
  back,
}: {
  ownerType: string;
  ownerId: string;
  back: string;
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [tooBig, setTooBig] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState<UploadState, FormData>(async (prev, data) => {
    const result = await uploadFileAction(prev, data);
    if (result.ok) {
      // uploaded: clear the chosen file so the next one starts fresh
      form.current?.reset();
      setChosen(null);
    }
    return result;
  }, {});

  return (
    <form ref={form} action={action} className="grid gap-2">
      <input type="hidden" name="ownerType" value={ownerType} />
      <input type="hidden" name="ownerId" value={ownerId} />
      <input type="hidden" name="back" value={back} />
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-dashed border-[#b7bfcc] bg-secondary/50 px-3.5 text-sm font-semibold text-primary hover:bg-secondary">
          <Paperclip className="size-4" aria-hidden />
          <span className="max-w-60 truncate">{chosen ?? "Choose a file"}</span>
          <input
            type="file"
            name="file"
            accept={ACCEPT}
            required
            className="sr-only"
            onChange={async (e) => {
              const el = e.currentTarget;
              const f = el.files?.[0];
              // big phone photos are shrunk before they're sent
              const small = f ? await shrinkImage(f) : undefined;
              if (f && small && small !== f) setInputFile(el, small);
              setChosen(small?.name ?? null);
              setTooBig(Boolean(small && small.size > MAX));
            }}
          />
        </label>
        <Button type="submit" size="sm" disabled={pending || !chosen || tooBig}>
          <Upload className="size-4" aria-hidden />
          {pending ? "Uploading…" : "Upload"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        PDF, images, Word, Excel, CSV or text · up to 4 MB
      </p>
      {tooBig && <p className="text-sm text-destructive">That file is over 4 MB.</p>}
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
    </form>
  );
}
