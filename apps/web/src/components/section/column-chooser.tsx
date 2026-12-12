"use client";

import { Columns3 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { rememberColumns, type ColumnDef } from "@/lib/columns";
import { cn } from "@/lib/utils";

/**
 * "Columns" button for a table: tick the columns to show. Hidden columns are hidden with one
 * small style rule (cells carry data-col), and remembered per list in a cookie so the server
 * renders the same choice next time.
 */
export function ColumnChooser({
  list,
  columns,
  hidden: initial,
}: {
  list: string;
  columns: ColumnDef[];
  hidden: string[];
}) {
  const [hidden, setHidden] = useState<string[]>(initial);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);

  const toggle = (key: string) => {
    const next = hidden.includes(key) ? hidden.filter((k) => k !== key) : [...hidden, key];
    setHidden(next);
    rememberColumns(list, next);
  };

  const css = hidden
    .filter((k) => /^[a-z0-9-]+$/.test(k))
    .map((k) => `[data-cols="${list}"] [data-col="${k}"]{display:none}`)
    .join("");

  return (
    <div ref={box} className="relative">
      {css && <style>{css}</style>}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={cn(
          "flex h-9 items-center gap-1.5 rounded-full border bg-card px-3 text-xs font-semibold text-muted-foreground hover:text-foreground",
          hidden.length > 0 && "text-foreground",
        )}
      >
        <Columns3 className="size-3.5" aria-hidden />
        Columns{hidden.length > 0 && ` (${columns.length - hidden.length})`}
      </button>
      {open && (
        <div className="absolute top-full right-0 z-40 mt-1.5 grid w-52 gap-0.5 rounded-xl border bg-card p-1.5 shadow-lg">
          {columns.map((c) => (
            <label
              key={c.key}
              className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted"
            >
              <input
                type="checkbox"
                checked={!hidden.includes(c.key)}
                onChange={() => toggle(c.key)}
                className="size-4 accent-primary"
              />
              {c.label}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
