"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * A delete button that asks first. With `typeToConfirm`, the person must type that text (e.g. a
 * project's name) before the final button works — for deletes that take a lot with them.
 * The server checks again; this only prevents slips.
 */
export function ConfirmDelete({
  action,
  fields,
  label,
  what,
  typeToConfirm,
  size = "sm",
}: {
  action: (formData: FormData) => void | Promise<void>;
  /** Hidden form fields, e.g. { taskId: "…" }. */
  fields: Record<string, string>;
  label: string;
  /** One line on what goes, shown when asking. */
  what: string;
  typeToConfirm?: string;
  size?: "sm" | "default";
}) {
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState("");
  const ready = !typeToConfirm || typed.trim() === typeToConfirm.trim();

  if (!asking)
    return (
      <Button
        type="button"
        variant="outline"
        size={size}
        onClick={() => setAsking(true)}
        className="w-fit text-destructive hover:text-destructive"
      >
        <Trash2 className="size-3.5" aria-hidden /> {label}
      </Button>
    );

  return (
    <form
      action={action}
      className="grid max-w-md gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4"
    >
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <p className="text-sm">{what}</p>
      {typeToConfirm && (
        <div className="grid gap-1.5">
          <label htmlFor="confirm-name" className="text-sm">
            Type <span className="font-semibold">{typeToConfirm}</span> to confirm
          </label>
          <Input
            id="confirm-name"
            name="confirmName"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            autoFocus
          />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="destructive" size="sm" disabled={!ready}>
          Yes, delete
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            setAsking(false);
            setTyped("");
          }}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
