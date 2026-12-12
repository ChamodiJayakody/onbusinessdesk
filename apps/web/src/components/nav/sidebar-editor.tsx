"use client";

import { ArrowDown, ArrowUp, Eye, EyeOff, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import type { NavSection } from "@/lib/navigation";
import {
  ALWAYS_SHOWN,
  arrangeSections,
  forgetNavPrefs,
  rememberNavPrefs,
  sectionKey,
  type NavPrefs,
} from "@/lib/nav-prefs";
import { cn } from "@/lib/utils";

const move = <T,>(list: T[], i: number, by: -1 | 1): T[] => {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j]!, next[i]!];
  return next;
};

/**
 * "Arrange sidebar": move departments and pages up or down, and hide pages you don't use.
 * Only pages this person may open are listed. Saved in a cookie for this browser.
 */
export function SidebarEditor({
  sections,
  prefs,
  onClose,
}: {
  /** Every section and link this person may see, before arranging. */
  sections: NavSection[];
  prefs: NavPrefs;
  onClose: () => void;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState(() => arrangeSections(sections, prefs, { keepHidden: true }));
  const [hidden, setHidden] = useState<string[]>(prefs.hidden);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const save = () => {
    rememberNavPrefs({
      sections: draft.map(sectionKey),
      links: draft.flatMap((s) => s.links.map((l) => l.href)),
      hidden: hidden.filter((h) => h !== ALWAYS_SHOWN),
    });
    onClose();
    router.refresh();
  };
  const reset = () => {
    forgetNavPrefs();
    onClose();
    router.refresh();
  };

  const iconBtn =
    "flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30 disabled:hover:bg-transparent";

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/25 p-4 backdrop-blur-[2px] sm:py-10"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Arrange sidebar"
        className="w-full max-w-lg rounded-2xl border bg-card p-5 text-card-foreground shadow-2xl sm:p-6"
      >
        <div className="mb-1 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Arrange sidebar</h2>
          <button type="button" onClick={onClose} aria-label="Close" className={iconBtn}>
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <p className="mb-4 text-sm text-muted-foreground">
          Move departments and pages up or down, and hide the pages you don&apos;t use. Only pages
          you&apos;re allowed to open are listed.
        </p>

        <ol className="grid max-h-[60vh] gap-3 overflow-y-auto pr-1">
          {draft.map((s, si) => (
            <li key={sectionKey(s)} className="rounded-xl border p-2">
              <div className="flex items-center justify-between gap-2 px-1 pb-1">
                <span className="text-xs font-semibold text-muted-foreground uppercase">
                  {s.title ?? "Personal"}
                </span>
                <span className="flex gap-0.5">
                  <button
                    type="button"
                    className={iconBtn}
                    disabled={si === 0}
                    onClick={() => setDraft((d) => move(d, si, -1))}
                    aria-label={`Move ${s.title ?? "Personal"} up`}
                  >
                    <ArrowUp className="size-3.5" aria-hidden />
                  </button>
                  <button
                    type="button"
                    className={iconBtn}
                    disabled={si === draft.length - 1}
                    onClick={() => setDraft((d) => move(d, si, 1))}
                    aria-label={`Move ${s.title ?? "Personal"} down`}
                  >
                    <ArrowDown className="size-3.5" aria-hidden />
                  </button>
                </span>
              </div>
              <ul className="grid gap-0.5">
                {s.links.map((l, li) => {
                  const off = hidden.includes(l.href) && l.href !== ALWAYS_SHOWN;
                  const setLinks = (links: typeof s.links) =>
                    setDraft((d) => d.map((x, i) => (i === si ? { ...x, links } : x)));
                  return (
                    <li
                      key={l.href}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-sm",
                        off ? "text-muted-foreground line-through" : "hover:bg-muted/60",
                      )}
                    >
                      <span className="truncate">{l.label}</span>
                      <span className="flex shrink-0 gap-0.5">
                        {l.href !== ALWAYS_SHOWN && (
                          <button
                            type="button"
                            className={iconBtn}
                            onClick={() =>
                              setHidden((h) =>
                                off ? h.filter((x) => x !== l.href) : [...h, l.href],
                              )
                            }
                            aria-label={off ? `Show ${l.label}` : `Hide ${l.label}`}
                            title={off ? "Show" : "Hide"}
                          >
                            {off ? (
                              <EyeOff className="size-3.5" aria-hidden />
                            ) : (
                              <Eye className="size-3.5" aria-hidden />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          className={iconBtn}
                          disabled={li === 0}
                          onClick={() => setLinks(move(s.links, li, -1))}
                          aria-label={`Move ${l.label} up`}
                        >
                          <ArrowUp className="size-3.5" aria-hidden />
                        </button>
                        <button
                          type="button"
                          className={iconBtn}
                          disabled={li === s.links.length - 1}
                          onClick={() => setLinks(move(s.links, li, 1))}
                          aria-label={`Move ${l.label} down`}
                        >
                          <ArrowDown className="size-3.5" aria-hidden />
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ol>

        <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-4">
          <Button type="button" onClick={save}>
            Save
          </Button>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <button
            type="button"
            onClick={reset}
            className="ml-auto text-sm text-muted-foreground hover:text-foreground hover:underline"
          >
            Back to the usual order
          </button>
        </div>
      </div>
    </div>,
    document.querySelector("[data-app-shell]") ?? document.body,
  );
}
