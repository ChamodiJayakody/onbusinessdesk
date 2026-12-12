"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

/**
 * A form over the page instead of a page of its own. It lives in the address (e.g. ?tab=new),
 * so errors, Back and refresh all keep it open; closing goes to `closeHref`.
 * It is drawn in the app shell, outside <main>, whose frosted glass would trap a fixed layer.
 */
export function Modal({
  title,
  closeHref,
  children,
  wide = false,
}: {
  title: string;
  closeHref: string;
  children: ReactNode;
  wide?: boolean;
}) {
  const router = useRouter();
  // drawn only in the browser (the server has no document to put it in)
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") router.push(closeHref, { scroll: false });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeHref, router]);

  if (!mounted) return null;
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[rgb(20_24_28/0.18)] p-4 backdrop-blur-md sm:py-10"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) router.push(closeHref, { scroll: false });
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-modal
        className={cn(
          "w-full rounded-[28px] border border-white/70 bg-card p-5 text-card-foreground shadow-[0_30px_80px_rgb(15_23_42/0.22),0_2px_6px_rgb(15_23_42/0.06)] sm:p-7",
          wide ? "max-w-3xl" : "max-w-xl",
        )}
      >
        <div className="mb-5 flex items-center justify-between gap-3 border-b pb-4">
          <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
          <Link
            href={closeHref}
            scroll={false}
            aria-label="Close"
            className="flex size-9 items-center justify-center rounded-full border bg-card text-muted-foreground shadow-sm hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </Link>
        </div>
        {children}
      </div>
    </div>,
    document.querySelector("[data-app-shell]") ?? document.body,
  );
}
