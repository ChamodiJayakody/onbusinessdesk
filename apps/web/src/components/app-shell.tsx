"use client";

import { SIDEBAR_COOKIE } from "@/lib/shell-cookies";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChartColumn,
  CreditCard,
  FileText,
  FolderKanban,
  House,
  ListChecks,
  NotebookPen,
  Webhook,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Briefcase,
  Landmark,
  ServerCog,
  Users,
  UsersRound,
  X,
  type LucideIcon,
  ClipboardList,
  Package,
  Timer,
  BookOpen,
  TreePalm,
  CalendarDays,
  MessagesSquare,
  TrendingUp,
  PhoneCall,
  Handshake,
  Contact,
  CalendarHeart,
  ClipboardCheck,
  HeartHandshake,
  Truck,
  Store,
  ShoppingBasket,
  Boxes,
  Warehouse,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { roleLabel } from "@/lib/roles";
import type { NavIcon, NavSection } from "@/lib/navigation";
import { arrangeSections, EMPTY_NAV, type NavPrefs } from "@/lib/nav-prefs";
import { cn } from "@/lib/utils";
import { SidebarEditor } from "./nav/sidebar-editor";
import { ProfileMenu } from "@/components/profile/profile-menu";
import { AccountMenu, type Business } from "./account-menu";
import { Logo } from "./logo";
import { RunningTimerPill } from "./time/running-timer";
import type { RunningTimer } from "@obd/application";

/** Remembers whether the sidebar is collapsed. Read by app/dashboard/layout.tsx. */
/** Dark or light sidebar, chosen in the profile menu. */

const ICONS: Record<NavIcon, LucideIcon> = {
  home: House,
  "my-work": ListChecks,
  "my-space": NotebookPen,
  webhooks: Webhook,
  time: Timer,
  leave: TreePalm,
  manual: BookOpen,
  calendar: CalendarDays,
  chat: MessagesSquare,
  bank: Landmark,
  sales: TrendingUp,
  "follow-ups": PhoneCall,
  people: Contact,
  holidays: CalendarHeart,
  onboarding: ClipboardCheck,
  "dept-people": HeartHandshake,
  projects: FolderKanban,
  clients: Users,
  overview: ChartColumn,
  invoices: FileText,
  quotes: ClipboardList,
  items: Package,
  payments: CreditCard,
  income: ArrowDownLeft,
  expenses: ArrowUpRight,
  suppliers: Truck,
  counter: ShoppingBasket,
  inventory: Boxes,
  "dept-logistics": Warehouse,
  team: UsersRound,
  settings: Settings,
  "dept-projects": Briefcase,
  "dept-crm": Handshake,
  "dept-sales": Store,
  "dept-finance": Landmark,
  "dept-admin": ServerCog,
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
        d="M72 0C72 16 64 24 48 24H14Q6 24 6 32V64Q6 72 14 72H48C64 72 72 80 72 96Z"
      />
    </svg>
  );
}

/**
 * A department in the collapsed rail (e.g. Finance & Accounting). Clicking it opens the flyout
 * with that department's pages. It shows the active tab when the current page belongs to it.
 */
function DepartmentButton({
  section,
  active,
  open,
  onToggle,
  tipProps,
}: {
  section: NavSection;
  active: boolean;
  open: boolean;
  onToggle: (el: HTMLElement) => void;
  tipProps: React.HTMLAttributes<HTMLButtonElement>;
}) {
  const Icon = ICONS[section.icon ?? "settings"];
  return (
    <button
      type="button"
      data-department
      aria-label={section.title ?? undefined}
      aria-haspopup="menu"
      aria-expanded={open}
      onClick={(e) => onToggle(e.currentTarget)}
      {...tipProps}
      className={cn(
        "relative isolate flex size-12 shrink-0 items-center justify-center rounded-lg transition-colors",
        !active && "text-frame-foreground hover:bg-frame-hover hover:text-frame-strong",
        open && !active && "bg-frame-hover-strong text-frame-strong",
      )}
    >
      {active && <ActiveTab />}
      <span
        className={cn(
          "relative flex items-center justify-center",
          active && "size-12 rounded-lg bg-frame-active shadow-[0_4px_14px_rgb(18_23_51/0.12)]",
        )}
      >
        <span
          className={cn(
            "flex size-8 items-center justify-center rounded-md",
            active && "bg-frame-active-icon text-frame-active-icon-fg",
          )}
        >
          <Icon className="size-[18px]" aria-hidden />
        </span>
      </span>
    </button>
  );
}

/** The link that matches the page best: the longest href the path starts with. */
/** A red count after a sidebar link (unread chat messages). */
function UnreadPill({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span
      aria-label={`${count} unread`}
      className="ml-auto min-w-5 rounded-full bg-[#ef4444] px-1.5 text-center text-[11px] leading-5 font-bold text-white tabular-nums"
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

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
  sections: allSections,
  navPrefs = EMPTY_NAV,
  email,
  myName,
  avatar,
  showBilling,
  current,
  businesses,
  canOpenSettings,
  initialCollapsed,
  runningTimer,
  unreadChat = 0,
  sidebarStyle = "light",
  theme = "light",
  children,
}: {
  /** Every section and link this person may open (before their own arranging). */
  sections: NavSection[];
  /** How this person arranged the sidebar (order, hidden pages). */
  navPrefs?: NavPrefs;
  email: string;
  myName: string;
  avatar: string | null;
  showBilling: boolean;
  current: Business;
  businesses: Business[];
  canOpenSettings: boolean;
  initialCollapsed: boolean;
  runningTimer: RunningTimer | null;
  /** Unread chat messages: a badge on the Chat link. */
  unreadChat?: number;
  /** Light (the default) or dark sidebar: each person's choice (profile menu). */
  sidebarStyle?: "dark" | "light";
  /** Light or dark for the whole app (each person chooses in the profile menu). */
  theme?: "dark" | "light";
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const sections = arrangeSections(allSections, navPrefs);
  const [arranging, setArranging] = useState(false);
  const active = activeHref(pathname, sections);
  const badgeFor = (href: string) => (href === "/dashboard/chat" ? unreadChat : 0);
  const [menuOpen, setMenuOpen] = useState(false);

  const [collapsed, setCollapsed] = useState(initialCollapsed);
  /**
   * The rail's tooltip: one bubble, placed next to whichever icon is hovered or focused.
   * It is drawn with `position: fixed` so the scrolling link list can't clip it.
   */
  const [tip, setTip] = useState<{ label: string; top: number; left: number } | null>(null);
  /** The department whose pages are open in the flyout next to the rail (collapsed sidebar only). */
  const [flyout, setFlyout] = useState<{ title: string; top: number; left: number } | null>(null);
  const flyoutRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!flyout) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent) {
        if (e.key === "Escape") setFlyout(null);
        return;
      }
      const t = e.target as HTMLElement;
      // clicks inside the panel, or on a department button (which toggles itself), don't close it here
      if (!flyoutRef.current?.contains(t) && !t.closest("[data-department]")) setFlyout(null);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [flyout]);
  const toggleFlyout = (title: string, el: HTMLElement) => {
    setTip(null);
    if (flyout?.title === title) return setFlyout(null);
    const r = el.getBoundingClientRect();
    setFlyout({ title, top: r.top, left: r.right + 12 });
  };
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
    setFlyout(null);
    // a cookie, so the server draws the right width on the next page load (no jump)
    document.cookie = `${SIDEBAR_COOKIE}=${next ? "collapsed" : "open"}; path=/; max-age=31536000; samesite=lax`;
  };

  /** The sidebar. `compact` = the icon-only rail (desktop, collapsed). The phone drawer is never compact. */
  const sidebar = (compact: boolean) => (
    <nav
      aria-label="Main"
      // on a phone, following a link closes the menu
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("a")) {
          setMenuOpen(false);
          setFlyout(null);
        }
      }}
      className={cn("flex h-full flex-col pt-4 pb-3", compact ? "px-0" : "px-3.5")}
    >
      <div
        className={cn(
          "flex pb-4",
          compact ? "flex-col items-center gap-3" : "items-center justify-between gap-2 px-1",
        )}
      >
        <Link href="/dashboard" aria-label="Home" className="min-w-0">
          <Logo
            compact={compact}
            business={{ name: current.name, logoUrl: current.logoUrl ?? null }}
          />
        </Link>
        <button
          type="button"
          aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
          {...tipProps(compact ? "Expand sidebar" : "Collapse sidebar", compact)}
          aria-expanded={!compact}
          onClick={toggleCollapsed}
          className="hidden size-8 items-center justify-center rounded-md text-frame-foreground hover:bg-frame-hover-strong hover:text-frame-strong md:flex"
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
          className="flex size-10 items-center justify-center rounded-md border border-frame-line text-frame-foreground md:hidden"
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
          compact
            ? "gap-1 overflow-x-hidden py-4 pl-[18px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            : "-mx-1 gap-0.5 px-1",
        )}
      >
        {sections.map((section) =>
          compact && section.title ? (
            <DepartmentButton
              key={section.title}
              section={section}
              active={section.links.some((l) => l.href === active)}
              open={flyout?.title === section.title}
              onToggle={(el) => toggleFlyout(section.title!, el)}
              tipProps={tipProps(section.title, !flyout)}
            />
          ) : (
            <div key={section.title ?? "personal"} className="grid gap-1">
              {section.title && (
                <p className="px-3 pt-3 pb-1 text-[10.5px] font-bold tracking-[0.09em] text-frame-muted uppercase in-data-[sidebar=light]:text-[11.5px] in-data-[sidebar=light]:font-medium in-data-[sidebar=light]:tracking-normal in-data-[sidebar=light]:normal-case">
                  {section.title}
                </p>
              )}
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
                        "relative isolate flex size-12 shrink-0 items-center justify-center rounded-lg transition-colors",
                        !isActive &&
                          "text-frame-foreground hover:bg-frame-hover hover:text-frame-strong",
                      )}
                    >
                      {isActive && <ActiveTab />}
                      {badgeFor(link.href) > 0 && (
                        <span
                          aria-label={`${badgeFor(link.href)} unread`}
                          className="absolute top-1.5 right-1.5 z-10 size-2.5 rounded-full bg-[#ef4444] ring-2 ring-frame"
                        />
                      )}
                      <span
                        className={cn(
                          "relative flex items-center justify-center",
                          isActive &&
                            "size-12 rounded-lg bg-frame-active shadow-[0_4px_14px_rgb(18_23_51/0.12)]",
                        )}
                      >
                        <span
                          className={cn(
                            "flex size-8 items-center justify-center rounded-md",
                            isActive && "bg-frame-active-icon text-frame-active-icon-fg",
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
                      "flex min-h-9 shrink-0 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors",
                      isActive
                        ? "bg-frame-active font-semibold text-frame-active-fg in-data-[sidebar=light]:rounded-xl in-data-[sidebar=light]:font-medium in-data-[sidebar=light]:shadow-[0_6px_18px_rgb(22_51_68/0.08)]"
                        : "font-medium text-frame-foreground hover:bg-frame-hover hover:text-frame-strong in-data-[sidebar=light]:rounded-xl in-data-[sidebar=light]:font-normal",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-[30px] items-center justify-center rounded-md",
                        isActive
                          ? "bg-frame-active-icon text-frame-active-icon-fg in-data-[sidebar=light]:rounded-lg"
                          : "bg-frame-hover in-data-[sidebar=light]:bg-transparent",
                      )}
                    >
                      <Icon className="size-4" aria-hidden />
                    </span>
                    {link.label}
                    {isActive && (
                      <span
                        aria-hidden
                        className="sidebar-dot ml-auto size-1.5 rounded-full bg-brand"
                      />
                    )}
                    <UnreadPill count={badgeFor(link.href)} />
                  </Link>
                );
              })}
            </div>
          ),
        )}
      </div>
      <div className={cn("pt-3", compact ? "flex justify-center" : "w-full")}>
        <AccountMenu
          email={email}
          myName={myName}
          current={current}
          businesses={businesses}
          canOpenSettings={canOpenSettings}
          compact={compact}
          tipProps={tipProps(
            `${current.name} · ${roleLabel(current.roleKey, current.roleName)}`,
            compact,
          )}
        />
      </div>
    </nav>
  );

  return (
    <div
      data-app-shell
      data-sidebar={sidebarStyle}
      data-theme={theme}
      className={cn("min-h-screen bg-frame md:flex", theme === "dark" && "dark")}
    >
      {/* desktop sidebar */}
      <aside
        className={cn(
          // z-30: the sidebar's own layer must sit above the frosted content sheet, or pop-ups
          // that open from it (the business switcher) are drawn behind the sheet
          "sticky top-0 z-30 hidden h-screen shrink-0 transition-[width] duration-200 md:block print:hidden",
          collapsed ? "w-[84px]" : "w-[240px]",
        )}
      >
        {sidebar(collapsed)}
      </aside>
      {collapsed && flyout && (
        <div
          ref={flyoutRef}
          role="menu"
          aria-label={flyout.title}
          className="fixed z-40 hidden w-60 overflow-y-auto rounded-lg bg-card p-2.5 text-foreground shadow-[0_24px_60px_rgb(0_0_0/0.45)] md:block"
          style={{
            top: flyout.top,
            left: flyout.left,
            maxHeight: `calc(100vh - ${flyout.top}px - 12px)`,
          }}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest("a")) setFlyout(null);
          }}
        >
          <p className="px-2.5 pt-1.5 pb-2 text-[10.5px] font-bold tracking-[0.09em] text-muted-foreground uppercase">
            {flyout.title}
          </p>
          {sections
            .find((sec) => sec.title === flyout.title)
            ?.links.map((link) => {
              const Icon = ICONS[link.icon];
              const isActive = link.href === active;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  role="menuitem"
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "flex min-h-9 items-center gap-2.5 rounded-md px-2.5 text-sm",
                    isActive ? "bg-secondary font-bold text-primary" : "hover:bg-muted",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-8 items-center justify-center rounded-md",
                      isActive ? "bg-card" : "bg-muted text-muted-foreground",
                    )}
                  >
                    <Icon className="size-4" aria-hidden />
                  </span>
                  {link.label}
                  <UnreadPill count={badgeFor(link.href)} />
                </Link>
              );
            })}
        </div>
      )}
      {collapsed && tip && (
        <div
          role="tooltip"
          className="pointer-events-none fixed z-50 hidden -translate-y-1/2 items-center md:flex"
          style={{ top: tip.top, left: tip.left }}
        >
          {/* the little arrow pointing at the icon */}
          <span aria-hidden className="-mr-1 size-2.5 rotate-45 rounded-[2px] bg-white" />
          <span className="rounded-md bg-white px-3 py-1.5 text-[13px] font-semibold whitespace-nowrap text-foreground shadow-[0_8px_24px_rgb(0_0_0/0.3)]">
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
          <aside className="absolute inset-y-0 left-0 w-[284px] bg-frame shadow-2xl in-data-[sidebar=light]:bg-frame/95 in-data-[sidebar=light]:backdrop-blur-xl">
            {sidebar(false)}
          </aside>
        </div>
      )}

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <ProfileMenu
          name={myName}
          email={email}
          avatar={avatar}
          showBilling={showBilling}
          sidebarStyle={sidebarStyle}
          theme={theme}
          onArrange={() => setArranging(true)}
        />
        {arranging && (
          <SidebarEditor
            sections={allSections}
            prefs={navPrefs}
            onClose={() => setArranging(false)}
          />
        )}
        {runningTimer && <RunningTimerPill timer={runningTimer} />}
        {/* phones only: the menu button and the business (on wider screens the sidebar shows it) */}
        <header className="flex items-center gap-3 px-4 py-2.5 pr-16 md:hidden print:hidden">
          <button
            type="button"
            aria-label="Open menu"
            onClick={() => setMenuOpen(true)}
            className="flex size-11 items-center justify-center rounded-md border border-frame-line text-frame-strong md:hidden"
          >
            <Menu className="size-5" />
          </button>
          <Logo business={{ name: current.name, logoUrl: current.logoUrl ?? null }} />
        </header>
        <main className="min-w-0 flex-1 bg-background p-4 text-foreground md:my-2 md:mr-2 md:rounded-xl md:ring-1 md:ring-frame-line md:p-6 md:pr-20 in-data-[sidebar=light]:bg-white/45 in-data-[sidebar=light]:backdrop-blur-xl md:in-data-[sidebar=light]:rounded-[26px] print:m-0 print:rounded-none print:bg-white print:p-0">
          {children}
        </main>
      </div>
    </div>
  );
}
