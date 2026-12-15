"use client";

import { useRef, useState } from "react";

/**
 * Computers: the business switcher, a running timer and the profile photo in one small bar that
 * hangs from the top middle of the window. It stays tucked away, with only its lower edge peeking
 * out, and slides down while you point at it, use the keyboard in it, or have one of its menus
 * open. Nothing sits in the page's right margin, so the page has the same space on both sides.
 */
export function TopBar({
  account,
  profile,
  timer,
  timerRunning,
}: {
  account: React.ReactNode;
  profile: React.ReactNode;
  timer: React.ReactNode;
  timerRunning: boolean;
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
        // tucked: only the bottom 12px shows; shown while pointed at, focused, or a menu is open
        "group fixed top-0 left-1/2 z-40 hidden -translate-x-1/2 -translate-y-[calc(100%-12px)] pt-2 transition-transform duration-200 ease-out focus-within:translate-y-0 has-[[aria-expanded=true]]:translate-y-0 data-shown:translate-y-0 md:block print:hidden " +
        // a wider strip under it, so it's easy to point at while tucked away
        "after:absolute after:inset-x-[-24px] after:top-full after:h-4 after:content-['']"
      }
    >
      <div className="flex items-center gap-1.5 rounded-2xl border border-border bg-card/95 p-1.5 shadow-[0_10px_30px_rgb(17_24_39/0.16)] backdrop-blur-xl">
        <div className="min-w-[220px]">{account}</div>
        {timer}
        {profile}
      </div>
      {/* the handle that peeks out: green and pulsing while a timer runs */}
      <span
        aria-hidden
        className={
          "absolute bottom-[3px] left-1/2 h-1 w-10 -translate-x-1/2 rounded-full transition-opacity group-focus-within:opacity-0 group-has-[[aria-expanded=true]]:opacity-0 group-data-shown:opacity-0 " +
          (timerRunning ? "animate-pulse bg-[#16a34a]" : "bg-muted-foreground/40")
        }
      />
    </div>
  );
}
