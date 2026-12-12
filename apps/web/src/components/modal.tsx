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
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/25 p-4 backdrop-blur-[2px] sm:py-10"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) router.push(closeHref, { scroll: false });
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          "w-full rounded-2xl border bg-card p-5 shadow-2xl sm:p-6",
          wide ? "max-w-4xl" : "max-w-2xl",
        )}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{title}</h2>
          <Link
            href={closeHref}
            scroll={false}
            aria-label="Close"
            className="flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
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
