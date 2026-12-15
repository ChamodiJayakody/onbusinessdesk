"use client";

import { Camera, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { setInputFile, shrinkImage } from "@/lib/shrink-image";

const MAX = 4 * 1024 * 1024;

/**
 * "Add a receipt" in the record form: a photo (phones offer the camera) or a PDF. Big photos
 * are shrunk first; a small preview shows what was chosen.
 */
export function ReceiptInput({ label = "Receipt (optional)" }: { label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const clear = () => {
    if (input.current) input.current.value = "";
    setName(null);
    setPreview(null);
    setError(null);
  };

  return (
    <div className="grid gap-2">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-dashed border-[#b7bfcc] bg-secondary/50 px-3.5 text-sm font-semibold text-primary hover:bg-secondary">
          <Camera className="size-4" aria-hidden />
          {busy ? "Preparing…" : name ? "Change" : "Add a photo or PDF"}
          <input
            ref={input}
            type="file"
            name="receipt"
            accept="image/*,application/pdf"
            className="sr-only"
            onChange={async (e) => {
              const el = e.currentTarget;
              const f = el.files?.[0];
              setError(null);
              if (!f) return clear();
              setBusy(true);
              const small = await shrinkImage(f);
              setBusy(false);
              if (small !== f) setInputFile(el, small);
              if (small.size > MAX) {
                setError("That file is over 4 MB. Choose a smaller one.");
                el.value = "";
                setName(null);
                setPreview(null);
                return;
              }
              setName(small.name);
              setPreview(small.type.startsWith("image/") ? URL.createObjectURL(small) : null);
            }}
          />
        </label>
        {name && (
          <span className="flex items-center gap-2 text-sm">
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element -- a local preview of the chosen photo
              <img src={preview} alt="" className="size-10 rounded border object-cover" />
            ) : null}
            <span className="max-w-48 truncate">{name}</span>
            <button
              type="button"
              onClick={clear}
              className="flex size-7 items-center justify-center rounded text-muted-foreground hover:bg-muted"
              aria-label="Remove the receipt"
            >
              <X className="size-4" aria-hidden />
            </button>
          </span>
        )}
      </div>
      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : (
        <p className="text-xs text-muted-foreground">
          A photo of the receipt or bill, or a PDF. On a phone you can take the photo now.
        </p>
      )}
    </div>
  );
}
