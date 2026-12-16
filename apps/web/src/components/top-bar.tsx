"use client";

import { ChevronDown } from "lucide-react";
import { useRef, useState } from "react";
import { BusinessTile } from "./account-menu";
import { Avatar } from "./profile/avatar";

/**
 * Computers: the business switcher, a running timer and the profile photo in one small bar that
 * hangs from the top middle of the window. While tucked away, a small tab peeks out under the top
 * edge with the business's logo and name and your photo, so it's always clear where it is and
 * which business you're in. Pointing at it (or tapping it, or using the keyboard in it) slides the
 * whole bar down. Nothing sits in the page's right margin, so the page has the same space on both
 * sides.
 */
export function TopBar({
  account,
  profile,
  timer,
  timerRunning,
  business,
  avatar,
  myName,
  bell,
  unread,
}: {
  account: React.ReactNode;
  profile: React.ReactNode;
  timer: React.ReactNode;
  timerRunning: boolean;
  business: { name: string; logoUrl: string | null };
  avatar: string | null;
  myName: string;
  bell: React.ReactNode;
  /** Unread notifications: a red count on the tucked tab too. */
  unread: number;
}) {
  // pointer events, not CSS :hover, so a tap opens it on a tablet too
  const [shown, setShown] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    setShown(true);
  };
  const hideSoon = () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setShown(false), 350);
  };
  return (
    <div
      data-shown={shown || undefined}
      onPointerEnter={show}
      onPointerLeave={(e) => e.pointerType === "mouse" && hideSoon()}
      onPointerDown={show}
      className={
        // tucked: the bar sits just above the window, only the tab under it shows; it slides down
        // while pointed at, focused, or while one of its menus is open
        "group fixed top-0 left-1/2 z-40 hidden -translate-x-1/2 -translate-y-full pt-2 transition-transform duration-200 ease-out focus-within:translate-y-0 has-[[aria-expanded=true]]:translate-y-0 data-shown:translate-y-0 md:block print:hidden"
      }
    >
      <div className="flex items-center gap-1.5 rounded-2xl border border-frame-line bg-frame p-1.5 text-frame-strong shadow-[0_10px_30px_rgb(17_24_39/0.22)]">
        <div className="min-w-[220px]">{account}</div>
        {timer}
        {bell}
        {profile}
      </div>

      {/* the tab that peeks out while tucked away */}
      <button
        type="button"
        tabIndex={-1}
        aria-hidden
        onClick={show}
        className={
          "absolute top-full left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-b-2xl border border-t-0 border-frame-line bg-frame py-1 pr-2 pl-1.5 text-xs font-semibold text-frame-strong shadow-[0_6px_18px_rgb(17_24_39/0.22)] transition-opacity duration-150 " +
          "group-focus-within:pointer-events-none group-focus-within:opacity-0 group-has-[[aria-expanded=true]]:pointer-events-none group-has-[[aria-expanded=true]]:opacity-0 group-data-shown:pointer-events-none group-data-shown:opacity-0"
        }
      >
        <BusinessTile
          name={business.name}
          logoUrl={business.logoUrl}
          className="size-6 rounded-md text-[10px]"
        />
        <span className="max-w-[180px] truncate">{business.name}</span>
        {timerRunning && (
          <span className="flex items-center gap-1 rounded-full bg-[#e2f5ea] px-1.5 py-0.5 text-[10.5px] text-[#13703f]">
            <span className="size-1.5 animate-pulse rounded-full bg-[#16a34a]" />
            Timer on
          </span>
        )}
        {unread > 0 && (
          <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#e5484d] px-1 text-[10px] font-bold text-white tabular-nums">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
        <span className="h-4 w-px bg-frame-line" />
        <Avatar name={myName} src={avatar} className="size-6 text-[10px]" />
        <ChevronDown className="size-3.5 text-frame-foreground" aria-hidden />
      </button>
    </div>
  );
}
