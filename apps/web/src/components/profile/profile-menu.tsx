"use client";

import {
  BookOpen,
  CreditCard,
  ListOrdered,
  LogOut,
  Moon,
  PanelLeft,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { signOut } from "@/app/login/actions";
import { rememberSidebarStyle, rememberTheme } from "@/lib/sidebar-style";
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
  sidebarStyle = "light",
  theme = "light",
  onArrange,
}: {
  name: string;
  email: string;
  avatar: string | null;
  showBilling: boolean;
  sidebarStyle?: "dark" | "light";
  theme?: "dark" | "light";
  /** Opens "Arrange sidebar". */
  onArrange?: () => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const chooseSidebar = (style: "dark" | "light") => {
    // a cookie, so the server draws the right sidebar on every page (no flash)
    rememberSidebarStyle(style);
    router.refresh();
  };
  const chooseTheme = (next: "dark" | "light") => {
    rememberTheme(next);
    router.refresh();
  };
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
          <Link
            role="menuitem"
            href="/dashboard/manual"
            className={item}
            onClick={() => setOpen(false)}
          >
            <BookOpen className="size-4 text-muted-foreground" aria-hidden /> User manual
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
          {onArrange && (
            <button
              type="button"
              role="menuitem"
              className={item}
              onClick={() => {
                setOpen(false);
                onArrange();
              }}
            >
              <ListOrdered className="size-4 text-muted-foreground" aria-hidden /> Arrange sidebar
            </button>
          )}
          <div className="my-1 border-t" />
          <div className="px-3 pt-2">
            <p className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-muted-foreground">
              <Moon className="size-3.5" aria-hidden /> Theme
            </p>
            <div
              role="radiogroup"
              aria-label="Theme"
              className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1"
            >
              {(["light", "dark"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={theme === t}
                  onClick={() => chooseTheme(t)}
                  className={
                    theme === t
                      ? "flex items-center justify-center gap-1.5 rounded-md bg-card py-1.5 text-xs font-semibold shadow-sm"
                      : "flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                  }
                >
                  <span
                    aria-hidden
                    className={
                      t === "dark"
                        ? "size-3 rounded-full bg-[#101316] ring-1 ring-[#3a4148]"
                        : "size-3 rounded-full border border-[#d9d5ce] bg-[#ffffff]"
                    }
                  />
                  {t === "dark" ? "Dark" : "Light"}
                </button>
              ))}
            </div>
          </div>
          <div className="px-3 py-2">
            <p className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-muted-foreground">
              <PanelLeft className="size-3.5" aria-hidden /> Sidebar
            </p>
            <div
              role="radiogroup"
              aria-label="Sidebar"
              className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1"
            >
              {(["dark", "light"] as const).map((style) => (
                <button
                  key={style}
                  type="button"
                  role="radio"
                  aria-checked={sidebarStyle === style}
                  onClick={() => chooseSidebar(style)}
                  className={
                    sidebarStyle === style
                      ? "flex items-center justify-center gap-1.5 rounded-md bg-card py-1.5 text-xs font-semibold shadow-sm"
                      : "flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                  }
                >
                  <span
                    aria-hidden
                    className={
                      style === "dark"
                        ? "size-3 rounded-sm bg-[#1b1a18]"
                        : "size-3 rounded-sm border border-[#c9d6d6] bg-[#e3ece9]"
                    }
                  />
                  {style === "dark" ? "Dark" : "Light"}
                </button>
              ))}
            </div>
          </div>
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
