"use client";

import { Check, Copy, Pencil, X } from "lucide-react";
import { useState } from "react";
import { updateContactFieldAction } from "@/app/dashboard/clients/actions";
import { cn } from "@/lib/utils";

/** A copy button: puts the text on the clipboard and says "Copied" for a moment. */
export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() =>
        void navigator.clipboard?.writeText(value).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1200);
        })
      }
      className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
      aria-label={`Copy ${label}`}
      title={`Copy ${label}`}
    >
      {copied ? <Check className="size-3" aria-hidden /> : <Copy className="size-3" aria-hidden />}
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

/**
 * One detail of a contact that can be changed where it's shown: the pencil turns it into a field,
 * Enter (or the tick) saves it. Without permission it's plain text.
 */
export function InlineField({
  contactId,
  field,
  label,
  value,
  canEdit,
  copy = false,
  multiline = false,
  type = "text",
  placeholder,
}: {
  contactId: string;
  field: "name" | "email" | "phone" | "address" | "tin" | "notes";
  label: string;
  value: string | null;
  canEdit: boolean;
  copy?: boolean;
  multiline?: boolean;
  type?: "text" | "email" | "tel";
  placeholder?: string;
}) {
  const [editing, setEditing] = useState(false);
  const input =
    "w-full rounded-xl border border-input bg-card px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

  return (
    <div className="grid gap-1 border-b py-2.5 last:border-0 sm:grid-cols-[140px_1fr] sm:items-start sm:gap-4">
      <dt className="pt-1 text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0">
        {editing ? (
          <form
            action={updateContactFieldAction}
            className={cn("flex gap-2", multiline ? "items-start" : "items-center")}
          >
            <input type="hidden" name="id" value={contactId} />
            <input type="hidden" name="field" value={field} />
            {multiline ? (
              <textarea
                name="value"
                defaultValue={value ?? ""}
                rows={3}
                maxLength={2000}
                className={input}
                autoFocus
                aria-label={label}
              />
            ) : (
              <input
                name="value"
                type={type}
                defaultValue={value ?? ""}
                placeholder={placeholder}
                className={cn(input, "h-9")}
                autoFocus
                aria-label={label}
                onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
              />
            )}
            <button
              type="submit"
              aria-label={`Save ${label.toLowerCase()}`}
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground hover:bg-primary/90"
            >
              <Check className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              aria-label="Cancel"
              className="flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
            >
              <X className="size-4" aria-hidden />
            </button>
          </form>
        ) : (
          <div className="group flex min-h-8 items-start justify-between gap-2">
            <span
              className={cn(
                "min-w-0 pt-1 text-sm font-medium break-words whitespace-pre-line",
                !value && "font-normal text-muted-foreground",
              )}
            >
              {value || "—"}
            </span>
            <span className="flex shrink-0 items-center gap-0.5">
              {copy && value && <CopyButton value={value} label={label.toLowerCase()} />}
              {canEdit && (
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  aria-label={`Change ${label.toLowerCase()}`}
                  title="Change"
                  className="flex size-7 items-center justify-center rounded-full text-muted-foreground opacity-60 group-hover:opacity-100 hover:bg-muted hover:text-foreground"
                >
                  <Pencil className="size-3.5" aria-hidden />
                </button>
              )}
            </span>
          </div>
        )}
      </dd>
    </div>
  );
}
