"use client";

import { CreditCard, LogOut, UserRound } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { signOut } from "@/app/login/actions";
import { Avatar } from "./avatar";

/**
 * The profile button that floats in the top-right corner of every page, with a small menu:
 * my profile, the plan and billing (only for people allowed to see it), and sign out.
 */
export function ProfileMenu({
  name,
  email,
  avatar,
  showBilling,
}: {
  name: string;
  email: string;
  avatar: string | null;
  showBilling: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (
        e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const item =
    "flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm font-medium hover:bg-muted";

  return (
    <div ref={ref} className="fixed top-3 right-4 z-30 md:top-4 md:right-6 print:hidden">
      <button
        type="button"
        aria-label="Your account"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="rounded-full shadow-[0_4px_14px_rgb(17_24_39/0.25)] ring-2 ring-white transition hover:ring-4 focus-visible:ring-4 focus-visible:outline-none"
      >
        <Avatar name={name} src={avatar} />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-64 rounded-lg border bg-card p-1.5 text-card-foreground shadow-[0_12px_32px_rgb(17_24_39/0.18)]"
        >
          <div className="flex items-center gap-3 px-3 py-2.5">
            <Avatar name={name} src={avatar} className="size-9" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold">{name}</p>
              <p className="truncate text-xs text-muted-foreground">{email}</p>
            </div>
          </div>
          <div className="my-1 border-t" />
          <Link
            role="menuitem"
            href="/dashboard/profile"
            className={item}
            onClick={() => setOpen(false)}
          >
            <UserRound className="size-4 text-muted-foreground" aria-hidden /> Your profile
          </Link>
          {showBilling && (
            <Link
              role="menuitem"
              href="/dashboard/billing"
              className={item}
              onClick={() => setOpen(false)}
            >
              <CreditCard className="size-4 text-muted-foreground" aria-hidden /> Plan and billing
            </Link>
          )}
          <div className="my-1 border-t" />
          <form action={signOut}>
            <button type="submit" role="menuitem" className={item}>
              <LogOut className="size-4 text-muted-foreground" aria-hidden /> Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
