"use client";

import type { NotificationRow } from "@obd/application";
import {
  Bell,
  CalendarClock,
  CheckCheck,
  ClipboardCheck,
  FileWarning,
  Handshake,
  MessageSquare,
  PackageMinus,
  UsersRound,
  Plane,
  Sparkles,
  SquareCheckBig,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { markReadAction, myNotificationsAction } from "@/app/dashboard/notifications/actions";
import { cn } from "@/lib/utils";

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  task_assigned: SquareCheckBig,
  task_review: ClipboardCheck,
  task_comment: MessageSquare,
  leave_request: Plane,
  leave_decided: Plane,
  onboarding: Sparkles,
  deal_assigned: Handshake,
  follow_up_assigned: CalendarClock,
  due_today: CalendarClock,
  invoice_overdue: FileWarning,
  low_stock: PackageMinus,
  chat_group: UsersRound,
};

function ago(d: Date) {
  const s = Math.max(0, (Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const days = Math.floor(s / 86400);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

/**
 * The bell: what needs me in this business. The red count is how many I haven't seen. Opening it
 * lists the latest 30; clicking one marks it read and goes there. The count is checked again every
 * couple of minutes while the window is open, and on opening the list.
 */
export function NotificationBell({
  unread: initial,
  placement = "below",
  className,
  onFrame = true,
}: {
  unread: number;
  placement?: "below" | "below-right";
  className?: string;
  /** Sits on the sidebar's colours (the top bar, the phone header). */
  onFrame?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(initial);
  const [items, setItems] = useState<NotificationRow[] | null>(null);
  const [pending, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);

  // the page frame's count is fresh on every full load; keep ours in step with it
  const [frameCount, setFrameCount] = useState(initial);
  if (frameCount !== initial) {
    setFrameCount(initial);
    setUnread(initial);
  }

  const load = () =>
    start(async () => {
      const r = await myNotificationsAction();
      setItems(r.items);
      setUnread(r.unread);
    });

  // check for new ones every two minutes while the window is in front
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      myNotificationsAction()
        .then((r) => {
          setUnread(r.unread);
          setItems((old) => (old ? r.items : old));
        })
        .catch(() => undefined);
    }, 120_000);
    return () => clearInterval(t);
  }, []);

  // close on a click outside or Esc
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const go = (n: NotificationRow) => {
    setOpen(false);
    if (!n.read) {
      setItems((list) => list?.map((x) => (x.id === n.id ? { ...x, read: true } : x)) ?? null);
      setUnread((u) => Math.max(0, u - 1));
      markReadAction([n.id])
        .then(setUnread)
        .catch(() => undefined);
    }
    router.push(n.href);
  };
  const readAll = () =>
    start(async () => {
      setItems((list) => list?.map((x) => ({ ...x, read: true })) ?? null);
      setUnread(await markReadAction("all"));
    });

  return (
    <div ref={box} className={cn("relative", className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={unread ? `Notifications, ${unread} new` : "Notifications"}
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) load();
        }}
        className={cn(
          "relative flex size-9 items-center justify-center rounded-full transition",
          onFrame
            ? "text-frame-foreground hover:bg-frame-hover hover:text-frame-strong"
            : "text-foreground/80 hover:bg-muted hover:text-foreground",
        )}
      >
        <Bell className="size-[18px]" aria-hidden />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#e5484d] px-1 text-[10px] font-bold text-white tabular-nums ring-2 ring-frame">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className={cn(
            "absolute top-full z-50 mt-2 w-[min(380px,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-[0_16px_40px_rgb(17_24_39/0.18)]",
            placement === "below" ? "left-1/2 -translate-x-1/2" : "right-0",
          )}
        >
          <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
            <p className="font-semibold">Notifications</p>
            {unread > 0 && (
              <button
                type="button"
                onClick={readAll}
                className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-primary hover:bg-muted"
              >
                <CheckCheck className="size-3.5" aria-hidden /> Mark all as read
              </button>
            )}
          </div>
          <div className="max-h-[min(70vh,480px)] overflow-y-auto">
            {items === null ? (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                {pending ? "Loading…" : ""}
              </p>
            ) : items.length === 0 ? (
              <div className="grid justify-items-center gap-2 px-4 py-10 text-center">
                <Bell className="size-6 text-muted-foreground" aria-hidden />
                <p className="text-sm font-medium">You&apos;re all caught up</p>
                <p className="text-xs text-muted-foreground">
                  Tasks, leave and other things that need you show up here.
                </p>
              </div>
            ) : (
              <ul className="divide-y">
                {items.map((n) => {
                  const Icon = ICONS[n.kind] ?? Bell;
                  return (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => go(n)}
                        className={cn(
                          "flex w-full gap-3 px-4 py-3 text-left transition hover:bg-muted/60",
                          !n.read && "bg-primary/[0.04]",
                        )}
                      >
                        <span
                          className={cn(
                            "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full",
                            n.kind === "invoice_overdue" || n.kind === "low_stock"
                              ? "bg-[#fde8e8] text-[#b3262c]"
                              : "bg-muted text-foreground/70",
                          )}
                        >
                          <Icon className="size-4" aria-hidden />
                        </span>
                        <span className="grid min-w-0 flex-1 gap-0.5">
                          <span className={cn("text-sm leading-snug", !n.read && "font-semibold")}>
                            {n.title}
                          </span>
                          {n.body && (
                            <span className="line-clamp-2 text-xs text-muted-foreground">
                              {n.body}
                            </span>
                          )}
                          <span className="text-[11px] text-muted-foreground">
                            {ago(n.createdAt)}
                          </span>
                        </span>
                        {!n.read && (
                          <span
                            className="mt-2 size-2 shrink-0 rounded-full bg-primary"
                            aria-label="New"
                          />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
