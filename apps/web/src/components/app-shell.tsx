"use client";

import {
  ArrowDownLeft,
  ArrowUpRight,
  ChartColumn,
  CreditCard,
  FileText,
  FolderKanban,
  House,
  ListChecks,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Tags,
  Users,
  UsersRound,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { roleLabel } from "@/lib/roles";
import type { NavIcon, NavSection } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { AccountMenu, type Business } from "./account-menu";
import { Logo } from "./logo";

/** Remembers whether the sidebar is collapsed. Read by app/dashboard/layout.tsx. */
export const SIDEBAR_COOKIE = "obd_sidebar";

const ICONS: Record<NavIcon, LucideIcon> = {
  home: House,
  "my-work": ListChecks,
  projects: FolderKanban,
  clients: Users,
  overview: ChartColumn,
  invoices: FileText,
  payments: CreditCard,
  income: ArrowDownLeft,
  expenses: ArrowUpRight,
  categories: Tags,
  team: UsersRound,
  settings: Settings,
};

/** The link that matches the page best: the longest href the path starts with. */
function activeHref(pathname: string, sections: NavSection[]) {
  const hrefs = sections.flatMap((s) => s.links.map((l) => l.href));
  return hrefs
    .filter((h) => pathname === h || pathname.startsWith(`${h}/`))
    .sort((a, b) => b.length - a.length)[0];
}

/**
 * The app frame: a dark sidebar and top bar around a light content sheet.
 * On a phone the sidebar is hidden behind the menu button in the top bar.
 */
export function AppShell({
  sections,
  email,
  current,
  businesses,
  canOpenSettings,
  initialCollapsed,
  children,
}: {
  sections: NavSection[];
  email: string;
  current: Business;
  businesses: Business[];
  canOpenSettings: boolean;
  initialCollapsed: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const active = activeHref(pathname, sections);
  const [menuOpen, setMenuOpen] = useState(false);

  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    // a cookie, so the server draws the right width on the next page load (no jump)
    document.cookie = `${SIDEBAR_COOKIE}=${next ? "collapsed" : "open"}; path=/; max-age=31536000; samesite=lax`;
  };

  /** The sidebar. `compact` = the icon-only rail (desktop, collapsed). The phone drawer is never compact. */
  const sidebar = (compact: boolean) => (
    <nav
      aria-label="Main"
      // on a phone, following a link closes the menu
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("a")) setMenuOpen(false);
      }}
      className={cn("flex h-full flex-col pt-5 pb-4", compact ? "items-center px-3" : "px-3.5")}
    >
      <div
        className={cn(
          "flex pb-4",
          compact ? "flex-col items-center gap-3" : "items-center justify-between px-1",
        )}
      >
        <Link href="/dashboard" aria-label="onbusinessdesk home">
          <Logo compact={compact} />
        </Link>
        <button
          type="button"
          aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
          title={compact ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!compact}
          onClick={toggleCollapsed}
          className="hidden size-10 items-center justify-center rounded-xl border border-frame-line text-frame-foreground hover:bg-white/5 hover:text-white md:flex"
        >
          {compact ? (
            <PanelLeftOpen className="size-[18px]" />
          ) : (
            <PanelLeftClose className="size-[18px]" />
          )}
        </button>
        <button
          type="button"
          aria-label="Close menu"
          onClick={() => setMenuOpen(false)}
          className="flex size-10 items-center justify-center rounded-xl border border-frame-line text-frame-foreground md:hidden"
        >
          <X className="size-5" />
        </button>
      </div>
      {/* the links scroll on a short screen; the business button below always stays in view */}
      <div
        className={cn(
          "-mx-1 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-1",
          compact && "items-center",
        )}
      >
        {sections.map((section) => (
          <div key={section.title ?? "personal"} className="grid gap-1">
            {section.title &&
              (compact ? (
                <hr aria-hidden className="mx-auto my-2 w-8 border-frame-line" />
              ) : (
                <p className="px-3 pt-3 pb-1 text-[10.5px] font-bold tracking-[0.09em] text-frame-muted uppercase">
                  {section.title}
                </p>
              ))}
            {section.links.map((link) => {
              const Icon = ICONS[link.icon];
              const isActive = link.href === active;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={isActive ? "page" : undefined}
                  // in the rail the label is hidden, so it becomes the link's name and tooltip
                  aria-label={compact ? link.label : undefined}
                  title={compact ? link.label : undefined}
                  className={cn(
                    "flex shrink-0 items-center text-sm transition-colors",
                    compact
                      ? "size-11 justify-center rounded-[14px]"
                      : "min-h-10 gap-3 rounded-[14px] px-2.5",
                    isActive
                      ? "bg-white font-bold text-foreground shadow-[0_6px_18px_rgb(0_0_0/0.25)]"
                      : "font-medium text-frame-foreground hover:bg-white/5 hover:text-white",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-[30px] items-center justify-center rounded-[10px]",
                      isActive ? "bg-secondary text-primary" : "bg-white/[0.06]",
                    )}
                  >
                    <Icon className="size-4" aria-hidden />
                  </span>
                  {!compact && link.label}
                </Link>
              );
            })}
          </div>
        ))}
      </div>
      <div className={cn("pt-3", !compact && "w-full")}>
        <AccountMenu
          email={email}
          current={current}
          businesses={businesses}
          canOpenSettings={canOpenSettings}
          compact={compact}
        />
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen bg-frame md:flex">
      {/* desktop sidebar */}
      <aside
        className={cn(
          "sticky top-0 hidden h-screen shrink-0 transition-[width] duration-200 md:block print:hidden",
          collapsed ? "w-[84px]" : "w-[264px]",
        )}
      >
        {sidebar(collapsed)}
      </aside>
      {/* phone menu */}
      {menuOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <button
            type="button"
            aria-label="Close menu"
            className="absolute inset-0 bg-black/50"
            onClick={() => setMenuOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 w-[284px] bg-frame shadow-2xl">
            {sidebar(false)}
          </aside>
        </div>
      )}

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 px-4 py-3.5 md:px-2 md:pr-7 print:hidden">
          <button
            type="button"
            aria-label="Open menu"
            onClick={() => setMenuOpen(true)}
            className="flex size-11 items-center justify-center rounded-xl border border-frame-line text-white md:hidden"
          >
            <Menu className="size-5" />
          </button>
          <span className="md:hidden">
            <Logo />
          </span>
          <p className="hidden min-w-0 items-center gap-2 text-sm md:flex">
            <span className="truncate font-bold text-white">{current.name}</span>
            <span className="rounded-full bg-white/[0.08] px-2.5 py-0.5 text-xs font-semibold text-frame-foreground">
              {roleLabel(current.roleKey)}
            </span>
          </p>
          <span
            title={email}
            className="ml-auto hidden size-10 items-center justify-center rounded-full bg-primary text-sm font-bold text-white md:flex"
          >
            {email.slice(0, 2).toUpperCase()}
          </span>
        </header>
        <main className="min-w-0 flex-1 bg-background p-5 text-foreground md:rounded-tl-[30px] md:p-8 print:rounded-none print:bg-white print:p-0">
          {children}
        </main>
      </div>
    </div>
  );
}
