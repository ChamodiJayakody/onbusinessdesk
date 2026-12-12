"use client";

import type { CalendarItem } from "@obd/application";
import { ArrowRight, CalendarDays, FolderKanban, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

function dayText(day: string) {
  return new Date(`${day}T00:00:00`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/**
 * Clicking a task on the calendar opens a small quick view first (what, which project, when,
 * done or late) with a link to the full task — so a look doesn't cost a page change.
 */
export function TaskPeek({
  item,
  className,
  children,
}: {
  item: CalendarItem;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const status = item.done ? "Done" : item.overdue ? "Late" : "Open";
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className={cn("w-full cursor-pointer text-left", className)}
        title={`${item.title}${item.sub ? ` · ${item.sub}` : ""}`}
      >
        {children}
      </button>
      {open &&
        // into the app shell (keeps the business colours), outside <main>: main's frosted glass
        // would otherwise trap a fixed layer inside it
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 p-4 backdrop-blur-[2px]"
            onClick={() => setOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Task quick view"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl border bg-card p-5 text-left shadow-xl"
            >
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-semibold tracking-wide text-[#1e40af] uppercase">Task</p>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="-mt-1 -mr-1 flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
                  aria-label="Close"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>
              <h2
                className={cn(
                  "mt-1 text-lg leading-snug font-semibold",
                  item.done && "line-through opacity-70",
                )}
              >
                {item.title}
              </h2>
              <dl className="mt-4 grid gap-2.5 text-sm">
                {item.sub && (
                  <div className="flex items-center gap-2">
                    <FolderKanban className="size-4 text-muted-foreground" aria-hidden />
                    <dt className="sr-only">Project</dt>
                    <dd>{item.sub}</dd>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <CalendarDays className="size-4 text-muted-foreground" aria-hidden />
                  <dt className="sr-only">Due</dt>
                  <dd>Due {dayText(item.days[0] ?? "")}</dd>
                </div>
                <div className="flex items-center gap-2">
                  <dt className="sr-only">Status</dt>
                  <dd>
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-0.5 text-xs font-semibold",
                        item.done && "bg-[#e3f5ec] text-[#17603f]",
                        item.overdue && "bg-destructive/10 text-destructive",
                        !item.done && !item.overdue && "bg-[#e0ecff] text-[#1e40af]",
                      )}
                    >
                      {status}
                    </span>
                  </dd>
                </div>
              </dl>
              <Link
                href={item.href}
                className="mt-5 inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
              >
                Open task <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
          </div>,
          document.querySelector("[data-app-shell]") ?? document.body,
        )}
    </>
  );
}
