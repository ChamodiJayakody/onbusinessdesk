"use client";

import { ChevronDown, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

export type NewMenuItem = { label: string; href: string };

/** The one "+ New" button on Home, with the things this person may create in a small menu. */
export function NewMenu({ items }: { items: NewMenuItem[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  if (items.length === 0) return null;
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary pr-3 pl-4 text-sm font-semibold text-primary-foreground shadow-sm transition hover:brightness-110"
      >
        <Plus className="size-4" aria-hidden />
        New
        <ChevronDown
          className={`size-4 opacity-70 transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden
        />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-30 mt-2 grid min-w-44 gap-0.5 rounded-xl border bg-card p-1.5 shadow-[0_16px_40px_rgb(0_0_0/0.12)]"
        >
          {items.map((i) => (
            <Link
              key={i.href}
              role="menuitem"
              href={i.href}
              onClick={() => setOpen(false)}
              className="rounded-lg px-3 py-2 text-sm font-medium hover:bg-muted"
            >
              {i.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
