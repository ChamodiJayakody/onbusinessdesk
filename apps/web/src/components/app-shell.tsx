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

/**
 * The collapsed rail's "tab": the light page panel bulges out around the active icon, so its
 * white tile looks joined to the page. Drawn in the page colour, from 6px left of the tile to
 * the rail's right edge (84px), with curved corners where it meets the panel.
 */
function ActiveTab() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 72 96"
      className="absolute -top-6 -left-1.5 h-24 w-[72px] text-background"
    >
      <path
        fill="currentColor"
        d="M72 0C72 16 64 24 48 24H22Q6 24 6 40V56Q6 72 22 72H48C64 72 72 80 72 96Z"
      />
    </svg>
  );
}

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
  /**
   * The rail's tooltip: one bubble, placed next to whichever icon is hovered or focused.
   * It is drawn with `position: fixed` so the scrolling link list can't clip it.
   */
  const [tip, setTip] = useState<{ label: string; top: number; left: number } | null>(null);
  const tipProps = (label: string, on: boolean) =>
    on
      ? {
          onMouseEnter: (e: React.MouseEvent<HTMLElement>) => showTip(label, e.currentTarget),
          onFocus: (e: React.FocusEvent<HTMLElement>) => showTip(label, e.currentTarget),
          onMouseLeave: () => setTip(null),
          onBlur: () => setTip(null),
        }
      : {};
  const showTip = (label: string, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setTip({ label, top: r.top + r.height / 2, left: r.right + 12 });
  };
  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    setTip(null);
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
      className={cn("flex h-full flex-col pt-5 pb-4", compact ? "px-0" : "px-3.5")}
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
          {...tipProps(compact ? "Expand sidebar" : "Collapse sidebar", compact)}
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
        onScroll={() => setTip(null)}
        className={cn(
          "flex min-h-0 flex-1 flex-col overflow-y-auto",
          // rail: icons sit 18px from the left so the active tab can run to the rail's right edge
          compact ? "gap-1 py-4 pl-[18px]" : "-mx-1 gap-0.5 px-1",
        )}
      >
        {sections.map((section) => (
          <div key={section.title ?? "personal"} className="grid gap-1">
            {section.title &&
              (compact ? (
                <hr aria-hidden className="my-2 ml-2 w-8 border-frame-line" />
              ) : (
                <p className="px-3 pt-3 pb-1 text-[10.5px] font-bold tracking-[0.09em] text-frame-muted uppercase">
                  {section.title}
                </p>
              ))}
            {section.links.map((link) => {
              const Icon = ICONS[link.icon];
              const isActive = link.href === active;
              if (compact) {
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    aria-current={isActive ? "page" : undefined}
                    // the label is hidden in the rail, so it becomes the link's name and tooltip
                    aria-label={link.label}
                    {...tipProps(link.label, true)}
                    className={cn(
                      "relative isolate flex size-12 shrink-0 items-center justify-center rounded-2xl transition-colors",
                      !isActive && "text-frame-foreground hover:bg-white/[0.06] hover:text-white",
                    )}
                  >
                    {isActive && <ActiveTab />}
                    <span
                      className={cn(
                        "relative flex items-center justify-center",
                        isActive &&
                          "size-12 rounded-2xl bg-white shadow-[0_4px_14px_rgb(18_23_51/0.12)]",
                      )}
                    >
                      <span
                        className={cn(
                          "flex size-8 items-center justify-center rounded-[10px]",
                          isActive && "bg-secondary text-primary",
                        )}
                      >
                        <Icon className="size-[18px]" aria-hidden />
                      </span>
                    </span>
                  </Link>
                );
              }
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "flex min-h-10 shrink-0 items-center gap-3 rounded-[14px] px-2.5 text-sm transition-colors",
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
                  {link.label}
                </Link>
              );
            })}
          </div>
        ))}
      </div>
      <div className={cn("pt-3", compact ? "flex justify-center" : "w-full")}>
        <AccountMenu
          email={email}
          current={current}
          businesses={businesses}
          canOpenSettings={canOpenSettings}
          compact={compact}
          tipProps={tipProps(`${current.name} · ${roleLabel(current.roleKey)}`, compact)}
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
      {collapsed && tip && (
        <div
          role="tooltip"
          className="pointer-events-none fixed z-50 hidden -translate-y-1/2 items-center md:flex"
          style={{ top: tip.top, left: tip.left }}
        >
          {/* the little arrow pointing at the icon */}
          <span aria-hidden className="-mr-1 size-2.5 rotate-45 rounded-[2px] bg-white" />
          <span className="rounded-xl bg-white px-3 py-1.5 text-[13px] font-semibold whitespace-nowrap text-foreground shadow-[0_8px_24px_rgb(0_0_0/0.3)]">
            {tip.label}
          </span>
        </div>
      )}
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
