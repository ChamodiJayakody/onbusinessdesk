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
  NotebookPen,
  Menu,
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
  PencilRuler,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { NavIcon, NavSection } from "@/lib/navigation";
import { arrangeSections, EMPTY_NAV, type NavPrefs } from "@/lib/nav-prefs";
import { cn } from "@/lib/utils";
import { SidebarEditor } from "./nav/sidebar-editor";
import { ProfileMenu } from "@/components/profile/profile-menu";
import { AccountMenu, type Business } from "./account-menu";
import { Logo } from "./logo";
import { RunningTimerPill } from "./time/running-timer";
import { TopBar } from "./top-bar";
import { NotificationBell } from "./notification-bell";
import { ThemeToggle } from "./theme-toggle";
import type { RunningTimer } from "@obd/application";

/** Dark or light sidebar, chosen in the profile menu. */

const ICONS: Record<NavIcon, LucideIcon> = {
  home: House,
  "my-work": ListChecks,
  "my-space": NotebookPen,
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
      preserveAspectRatio="none"
      // width in px so it always ends at the rail's edge (18px inset + tile + 6px); height follows the tile
      className="absolute top-[-1.5rem] left-[-6px] h-[6rem] w-[72px] text-background in-data-[sidebar=light]:text-white/45"
    >
      <path
        fill="currentColor"
        d="M72 0C72 16 64 24 48 24H14Q6 24 6 32V64Q6 72 14 72H48C64 72 72 80 72 96Z"
      />
    </svg>
  );
}

/**
 * A department in the narrow rail (e.g. Finance & Accounting). Clicking it opens the full sidebar
 * so one of its pages can be picked. It shows the active tab when the current
 * page belongs to it.
 */
function DepartmentButton({
  section,
  active,
  onOpen,
}: {
  section: NavSection;
  active: boolean;
  /** Gets where the button is on screen, so the wide sidebar can open with its pages right there. */
  onOpen: (top: number) => void;
}) {
  const Icon = ICONS[section.icon ?? "settings"];
  return (
    <button
      type="button"
      aria-label={section.title ?? undefined}
      onClick={(e) => onOpen(e.currentTarget.getBoundingClientRect().top)}
      className={cn(
        "group flex w-12 shrink-0 flex-col items-center gap-1 pb-1.5",
        active ? "text-frame-strong" : "text-frame-foreground hover:text-frame-strong",
      )}
    >
      <RailIcon Icon={Icon} active={active} />
      <RailLabel text={section.title ?? ""} active={active} />
    </button>
  );
}

/** A rail item's icon tile; the active one gets the white tile and the tab joining it to the page. */
function RailIcon({
  Icon,
  active,
  dot,
}: {
  Icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  active: boolean;
  dot?: boolean;
}) {
  return (
    <span
      className={cn(
        "relative isolate flex size-12 shrink-0 items-center justify-center rounded-lg transition-colors",
        !active && "group-hover:bg-frame-hover",
      )}
    >
      {active && <ActiveTab />}
      {dot && (
        <span className="absolute top-1.5 right-1.5 z-10 size-2.5 rounded-full bg-[#ef4444] ring-2 ring-frame" />
      )}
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
    </span>
  );
}

/** Shorter names for the narrow rail, where the full ones don't fit (renamed departments keep theirs). */
const RAIL_NAMES: Record<string, string> = {
  "IT & Administration": "Admin",
  "Finance & Accounting": "Finance",
};

/** The name under a rail icon: small, centred, at most two lines. */
function RailLabel({ text, active }: { text: string; active: boolean }) {
  text = RAIL_NAMES[text] ?? text;
  return (
    <span
      className={cn(
        "line-clamp-2 w-[72px] text-center text-[10.5px] leading-[1.2] break-words",
        active ? "font-semibold" : "font-medium",
      )}
    >
      {text}
    </span>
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
  runningTimer,
  unreadChat = 0,
  unreadNotifications = 0,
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
  runningTimer: RunningTimer | null;
  /** Unread chat messages: a badge on the Chat link. */
  unreadChat?: number;
  /** Unread notifications, for the bell. */
  unreadNotifications?: number;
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

  /**
   * The sidebar is a narrow rail of icons with their names. It widens only when someone clicks a
   * department (Finance, CRM…) to pick one of its pages, and pushes the page aside rather than
   * covering it. Home, My space and User manual just open. Once the pointer leaves the wide sidebar
   * (or a page is picked, or Esc is pressed) it narrows again.
   */
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const closeSoon = (ms = 300) => {
    stopTimer();
    timer.current = setTimeout(() => setOpen(false), ms);
  };
  /** The department just clicked, and where its icon was, so its pages open beside it. */
  const [focus, setFocus] = useState<{ title: string; top: number } | null>(null);
  const asideRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!open || !focus) return;
    const aside = asideRef.current;
    const list = aside?.querySelector<HTMLElement>("[data-scroller]");
    const target = aside?.querySelector<HTMLElement>(`[data-section="${CSS.escape(focus.title)}"]`);
    if (!list || !target) return;
    // scroll so the department's heading sits level with the icon that was clicked
    const offset = target.getBoundingClientRect().top - list.getBoundingClientRect().top;
    list.scrollTop += offset - (focus.top - list.getBoundingClientRect().top) - 8;
  }, [open, focus]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  /**
   * The sidebar. `compact` = the icon-only rail. `withAccount`: the business switcher at the
   * bottom (phones only; on computers it is in the top bar).
   */
  const sidebar = (compact: boolean, withAccount = false) => (
    <nav
      aria-label="Main"
      // on a phone, following a link closes the menu
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("a")) {
          stopTimer();
          setMenuOpen(false);
          setOpen(false);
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
          aria-label="Close menu"
          onClick={() => setMenuOpen(false)}
          className="flex size-10 items-center justify-center rounded-md border border-frame-line text-frame-foreground md:hidden"
        >
          <X className="size-5" />
        </button>
      </div>
      {/* the links scroll on a short screen; the business button below always stays in view */}
      <div
        data-scroller
        className={cn(
          "flex min-h-0 flex-1 flex-col overflow-y-auto",
          // rail: icons sit 18px from the left so the active tab can run to the rail's right edge
          compact
            ? "gap-1 overflow-x-hidden pt-4 pb-8 pl-[18px] [mask-image:linear-gradient(to_bottom,black_calc(100%-36px),transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            : "-mx-1 gap-0.5 px-1",
        )}
      >
        {sections.map((section) =>
          compact && section.title ? (
            <DepartmentButton
              key={section.title}
              section={section}
              active={section.links.some((l) => l.href === active)}
              onOpen={(top) => {
                stopTimer();
                setFocus({ title: section.title!, top });
                setOpen(true);
              }}
            />
          ) : (
            <div
              key={section.title ?? "personal"}
              data-section={section.title ?? undefined}
              className={cn(
                "grid gap-1 rounded-xl transition-colors duration-500",
                !compact && focus?.title === section.title && open && "bg-frame-hover/60",
              )}
            >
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
                      className={cn(
                        "group flex w-12 shrink-0 flex-col items-center gap-1 pb-1.5",
                        isActive
                          ? "text-frame-strong"
                          : "text-frame-foreground hover:text-frame-strong",
                      )}
                    >
                      <RailIcon Icon={Icon} active={isActive} dot={badgeFor(link.href) > 0} />
                      <RailLabel text={link.label} active={isActive} />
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
      {/* edit the sidebar: always at the foot of it, in both the rail and the wide sidebar */}
      <div className={cn("w-full shrink-0 pt-2", compact ? "pl-[18px]" : "px-3")}>
        {compact ? (
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setArranging(true);
            }}
            aria-label="Edit sidebar"
            className="group flex w-12 flex-col items-center gap-1 pb-1.5 text-frame-foreground hover:text-frame-strong"
          >
            <span className="flex size-12 items-center justify-center rounded-lg border border-dashed border-frame-foreground/30 transition-colors group-hover:bg-frame-hover">
              <PencilRuler className="size-[18px]" aria-hidden />
            </span>
            <span className="w-[72px] text-center text-[10.5px] leading-[1.2] font-medium">
              Edit
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              setOpen(false);
              setArranging(true);
            }}
            className="flex w-full items-center gap-2.5 rounded-lg border border-dashed border-frame-foreground/30 px-3 py-2 text-sm font-medium text-frame-foreground transition-colors hover:bg-frame-hover hover:text-frame-strong"
          >
            <PencilRuler className="size-4" aria-hidden /> Edit sidebar
          </button>
        )}
      </div>
      {withAccount && (
        <div className="w-full pt-3">
          <AccountMenu
            email={email}
            myName={myName}
            avatar={avatar}
            current={current}
            businesses={businesses}
            canOpenSettings={canOpenSettings}
          />
        </div>
      )}
    </nav>
  );

  return (
    <div
      data-app-shell
      data-sidebar={sidebarStyle}
      data-theme={theme}
      className={cn("min-h-screen bg-frame md:flex", theme === "dark" && "dark")}
    >
      {/* computers: a narrow rail that widens (pushing the page) when a department is clicked */}
      <aside
        ref={asideRef}
        className={cn(
          "sticky top-0 z-30 hidden h-screen shrink-0 overflow-hidden transition-[width] duration-200 ease-out md:block print:hidden",
          open ? "w-[248px]" : "w-[84px]",
        )}
        // moving back in before it closes keeps it open
        onMouseEnter={stopTimer}
        onMouseLeave={() => {
          if (open) closeSoon();
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) closeSoon(0);
        }}
      >
        <div className={cn("h-full", open ? "w-[248px]" : "w-[84px]")}>{sidebar(!open)}</div>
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
          <aside className="absolute inset-y-0 left-0 w-[284px] bg-frame shadow-2xl in-data-[sidebar=light]:bg-frame/95 in-data-[sidebar=light]:backdrop-blur-xl">
            {sidebar(false, true)}
          </aside>
        </div>
      )}

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <TopBar
          account={
            <AccountMenu
              email={email}
              myName={myName}
              avatar={avatar}
              current={current}
              businesses={businesses}
              canOpenSettings={canOpenSettings}
              placement="below"
            />
          }
          profile={
            <ProfileMenu
              name={myName}
              email={email}
              avatar={avatar}
              showBilling={showBilling}
              sidebarStyle={sidebarStyle}
              theme={theme}
              onArrange={() => setArranging(true)}
            />
          }
          timer={runningTimer ? <RunningTimerPill timer={runningTimer} inBar /> : null}
          business={{ name: current.name, logoUrl: current.logoUrl ?? null }}
          avatar={avatar}
          myName={myName ?? email}
          timerRunning={Boolean(runningTimer)}
          bell={<NotificationBell unread={unreadNotifications} />}
          unread={unreadNotifications}
        />
        {arranging && (
          <SidebarEditor
            sections={allSections}
            prefs={navPrefs}
            onClose={() => setArranging(false)}
          />
        )}
        {runningTimer && <RunningTimerPill timer={runningTimer} />}
        {/* phones only: the menu button, the business and the profile photo */}
        <header className="flex items-center gap-3 py-2 pr-16 pl-3 md:hidden print:hidden">
          <button
            type="button"
            aria-label="Open menu"
            onClick={() => setMenuOpen(true)}
            className="flex size-11 items-center justify-center rounded-md border border-frame-line text-frame-strong md:hidden"
          >
            <Menu className="size-5" />
          </button>
          <Logo business={{ name: current.name, logoUrl: current.logoUrl ?? null }} />
          <div className="ml-auto flex items-center gap-1">
            <NotificationBell unread={unreadNotifications} placement="below-right" />
            <ProfileMenu
              name={myName}
              email={email}
              avatar={avatar}
              showBilling={showBilling}
              sidebarStyle={sidebarStyle}
              theme={theme}
              onArrange={() => setArranging(true)}
            />
          </div>
        </header>
        <main className="min-w-0 flex-1 bg-background p-3 text-foreground md:my-1.5 md:mr-1.5 md:rounded-xl md:ring-1 md:ring-frame-line md:px-5 md:pt-16 md:pb-4 in-data-[sidebar=light]:bg-white/45 in-data-[sidebar=light]:backdrop-blur-xl md:in-data-[sidebar=light]:rounded-[26px] print:m-0 print:rounded-none print:bg-white print:p-0">
          {children}
        </main>
      </div>
      <ThemeToggle theme={theme} />
    </div>
  );
}
