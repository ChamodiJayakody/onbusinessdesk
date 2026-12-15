"use client";

import { Check, ChevronsUpDown, LayoutGrid, LogOut, Plus, Settings } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { signOut } from "@/app/login/actions";
import { switchOrganization } from "@/app/dashboard/actions";
import { roleLabel } from "@/lib/roles";
import { initials } from "@/lib/initials";
import { cn } from "@/lib/utils";

export type Business = {
  id: string;
  name: string;
  roleKey: string;
  /** Their custom role's name in that business, if any. */
  roleName?: string | null;
  logoUrl?: string | null;
};

/** Each business gets its own tile colour, always the same one for the same name. */
const TILES = [
  "bg-brand-gradient",
  "bg-gradient-to-br from-teal-500 to-teal-700",
  "bg-gradient-to-br from-orange-400 to-orange-700",
  "bg-gradient-to-br from-fuchsia-500 to-purple-700",
  "bg-gradient-to-br from-sky-500 to-blue-700",
];
const tileFor = (name: string) =>
  TILES[[...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % TILES.length]!;

/** A business's coloured tile with its initials. */
export function BusinessTile({
  name,
  logoUrl,
  className,
}: {
  name: string;
  logoUrl?: string | null;
  className?: string;
}) {
  if (logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- a small private logo with a versioned URL
      <img
        src={logoUrl}
        alt=""
        aria-hidden
        className={cn("size-9 shrink-0 rounded-md bg-white object-cover", className)}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-md text-[13px] font-bold text-white",
        tileFor(name),
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

/**
 * Instagram-style account switcher at the bottom of the sidebar: one login, every business of that
 * email listed with the person's role, one click to switch. Switching is re-checked on the server.
 */
export function AccountMenu({
  email,
  myName = null,
  current,
  businesses,
  canOpenSettings,
  compact = false,
  tipProps = {},
  placement = "above",
}: {
  email: string;
  myName?: string | null;
  current: Business;
  businesses: Business[];
  canOpenSettings: boolean;
  compact?: boolean; // collapsed sidebar: just the business tile
  tipProps?: React.HTMLAttributes<HTMLButtonElement>; // the rail's tooltip handlers
  /** "below": the menu opens under the button (the top bar); "above": over it (phone drawer). */
  placement?: "above" | "below";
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

  const item = "flex min-h-10 w-full items-center gap-3 rounded-md px-2.5 text-left text-sm";

  return (
    <div ref={ref} className="relative">
      {open && (
        <div
          role="menu"
          aria-label="Your businesses"
          className={cn(
            "absolute left-0 z-20 grid w-[300px] gap-0.5 rounded-lg bg-card p-2.5 text-foreground shadow-[0_24px_60px_rgb(0_0_0/0.45)]",
            placement === "below" ? "top-full mt-2" : "bottom-full mb-2",
          )}
        >
          <Link
            href="/dashboard/profile"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="mb-1 flex items-center gap-3 rounded-lg bg-gradient-to-r from-[#eef1ff] to-[#f4eeff] p-2.5 hover:brightness-[0.98]"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-white">
              {initials(myName ?? email)}
            </span>
            <span className="grid min-w-0">
              <span className="truncate text-sm font-bold">{myName ?? "Signed in as"}</span>
              <span className="truncate text-xs text-muted-foreground">{email}</span>
            </span>
            <span className="ml-auto text-xs font-semibold text-primary">Profile ›</span>
          </Link>
          <p className="px-2.5 pt-2 pb-1 text-[10.5px] font-bold tracking-[0.09em] text-muted-foreground uppercase">
            Switch business
          </p>
          {businesses.map((b) => {
            const isCurrent = b.id === current.id;
            return (
              <form key={b.id} action={switchOrganization}>
                <input type="hidden" name="orgId" value={b.id} />
                <button
                  type="submit"
                  role="menuitemradio"
                  aria-checked={isCurrent}
                  disabled={isCurrent}
                  className={cn(
                    item,
                    "min-h-[52px]",
                    isCurrent ? "bg-secondary" : "hover:bg-muted",
                  )}
                >
                  <BusinessTile name={b.name} logoUrl={b.logoUrl} />
                  <span className="grid min-w-0 flex-1">
                    <span className="truncate font-bold">{b.name}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {roleLabel(b.roleKey, b.roleName)}
                    </span>
                  </span>
                  {isCurrent && <Check className="size-[18px] text-primary" strokeWidth={2.6} />}
                </button>
              </form>
            );
          })}
          <Link
            href="/choose"
            role="menuitem"
            onClick={() => setOpen(false)}
            className={cn(item, "hover:bg-muted")}
          >
            <LayoutGrid className="size-[17px] text-muted-foreground" />
            All businesses
          </Link>
          <Link
            href="/onboarding"
            role="menuitem"
            onClick={() => setOpen(false)}
            className={cn(item, "font-bold text-primary hover:bg-muted")}
          >
            <span className="flex size-9 items-center justify-center rounded-md border-[1.5px] border-dashed border-[#b7bfcc]">
              <Plus className="size-4" strokeWidth={2.4} />
            </span>
            Add a business
          </Link>
          <div className="mx-1.5 my-1 h-px bg-border" />
          {canOpenSettings && (
            <Link
              href="/dashboard/settings"
              role="menuitem"
              onClick={() => setOpen(false)}
              className={cn(item, "hover:bg-muted")}
            >
              <Settings className="size-[17px] text-muted-foreground" />
              Business settings
            </Link>
          )}
          <form action={signOut}>
            <button
              type="submit"
              role="menuitem"
              className={cn(item, "text-destructive hover:bg-red-50")}
            >
              <LogOut className="size-[17px]" />
              Log out
            </button>
          </form>
        </div>
      )}
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account and business menu"
        onClick={(e) => {
          tipProps.onMouseLeave?.(e); // hide the tooltip when the menu opens
          setOpen((v) => !v);
        }}
        {...(open ? {} : tipProps)}
        className={cn(
          "flex items-center rounded-lg border text-left transition-colors",
          placement === "below"
            ? "min-h-10 w-full gap-2 border-transparent px-1.5 py-1 text-foreground"
            : "text-frame-strong",
          placement !== "below" &&
            (compact ? "size-[54px] justify-center" : "min-h-[54px] w-full gap-2.5 px-2.5 py-2"),
          open
            ? "border-[#6d7bff] bg-primary/15 ring-[3px] ring-primary/25"
            : placement === "below"
              ? "hover:bg-muted"
              : "border-frame-line bg-frame-hover hover:bg-frame-hover-strong",
        )}
      >
        <BusinessTile
          name={current.name}
          logoUrl={current.logoUrl}
          className={cn("rounded-md", placement === "below" ? "size-8" : "size-[34px]")}
        />
        <span className={cn("grid min-w-0 flex-1", compact && "sr-only")}>
          <span className="truncate text-[13px] font-bold">{current.name}</span>
          <span
            className={cn(
              "truncate text-xs",
              placement === "below" ? "text-muted-foreground" : "text-frame-foreground",
            )}
          >
            {roleLabel(current.roleKey, current.roleName)}
          </span>
        </span>
        {!compact && (
          <ChevronsUpDown
            className={cn(
              "size-4",
              placement === "below" ? "text-muted-foreground" : "text-frame-foreground",
            )}
            aria-hidden
          />
        )}
      </button>
    </div>
  );
}
