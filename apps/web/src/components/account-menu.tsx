"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { signOut } from "@/app/login/actions";
import { switchOrganization } from "@/app/dashboard/actions";
import { roleLabel } from "@/lib/roles";

type Business = { id: string; name: string; roleKey: string };

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

function Avatar({ name }: { name: string }) {
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
      {initials(name) || "?"}
    </span>
  );
}

/**
 * Instagram-style account switcher at the bottom of the sidebar: one login, every business of that
 * email listed, one click to switch. Switching is re-checked on the server (membership in the database).
 */
export function AccountMenu({
  email,
  current,
  businesses,
}: {
  email: string;
  current: Business;
  businesses: Business[];
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (
        e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      {open && (
        <div
          role="menu"
          className="absolute bottom-full left-0 z-10 mb-2 grid w-64 gap-1 rounded-lg border bg-background p-2 text-sm shadow-lg"
        >
          <p className="px-2 pt-1 text-xs text-muted-foreground">Your businesses</p>
          {businesses.map((b) => (
            <form key={b.id} action={switchOrganization}>
              <input type="hidden" name="orgId" value={b.id} />
              <button
                type="submit"
                role="menuitem"
                disabled={b.id === current.id}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-accent disabled:cursor-default disabled:hover:bg-transparent"
              >
                <Avatar name={b.name} />
                <span className="grid min-w-0 flex-1">
                  <span className="truncate font-medium">{b.name}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {roleLabel(b.roleKey)}
                  </span>
                </span>
                {b.id === current.id && <span aria-label="Current business">✓</span>}
              </button>
            </form>
          ))}
          <Link
            href="/onboarding"
            role="menuitem"
            className="rounded-md px-2 py-1.5 hover:bg-accent"
            onClick={() => setOpen(false)}
          >
            + Add a business
          </Link>
          <div className="my-1 border-t" />
          <p className="truncate px-2 text-xs text-muted-foreground">Signed in as {email}</p>
          <form action={signOut}>
            <button
              type="submit"
              role="menuitem"
              className="w-full rounded-md px-2 py-1.5 text-left hover:bg-accent"
            >
              Sign out
            </button>
          </form>
        </div>
      )}
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 rounded-md p-2 text-left text-sm hover:bg-accent"
      >
        <Avatar name={current.name} />
        <span className="grid min-w-0 flex-1">
          <span className="truncate font-medium">{current.name}</span>
          <span className="truncate text-xs text-muted-foreground">{email}</span>
        </span>
        <span aria-hidden className="text-muted-foreground">
          ⌃
        </span>
      </button>
    </div>
  );
}
