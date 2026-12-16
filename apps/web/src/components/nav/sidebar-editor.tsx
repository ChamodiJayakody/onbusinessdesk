"use client";

import { ArrowDown, ArrowUp, MinusCircle, PlusCircle, X } from "lucide-react";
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

const move = <T,>(list: T[], i: number, by: -1 | 1): T[] => {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j]!, next[i]!];
  return next;
};

/**
 * "Edit sidebar": move departments and pages up or down, remove the pages you don't use, and add
 * them back from "Removed pages" at any time. Only pages this person may open are listed. Saved
 * in a cookie for this browser.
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

  const removed = draft.flatMap((sec) =>
    sec.links
      .filter((l) => hidden.includes(l.href) && l.href !== ALWAYS_SHOWN)
      .map((link) => ({ link, section: sec.title ?? "Personal" })),
  );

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
        aria-label="Edit sidebar"
        className="w-full max-w-lg rounded-2xl border bg-card p-5 text-card-foreground shadow-2xl sm:p-6"
      >
        <div className="mb-1 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Edit sidebar</h2>
          <button type="button" onClick={onClose} aria-label="Close" className={iconBtn}>
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <p className="mb-4 text-sm text-muted-foreground">
          Move departments and pages up or down. Remove the pages you don&apos;t use; they wait
          under <strong>Removed pages</strong> and you can add them back any time. Only pages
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
                  if (hidden.includes(l.href) && l.href !== ALWAYS_SHOWN) return null;
                  const setLinks = (links: typeof s.links) =>
                    setDraft((d) => d.map((x, i) => (i === si ? { ...x, links } : x)));
                  return (
                    <li
                      key={l.href}
                      className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-sm hover:bg-muted/60"
                    >
                      <span className="truncate">{l.label}</span>
                      <span className="flex shrink-0 gap-0.5">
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
                        {l.href !== ALWAYS_SHOWN && (
                          <button
                            type="button"
                            onClick={() => setHidden((h) => [...h, l.href])}
                            className="ml-1 inline-flex h-7 items-center gap-1 rounded-full px-2 text-xs font-semibold text-destructive hover:bg-destructive/10"
                            aria-label={`Remove ${l.label} from the sidebar`}
                          >
                            <MinusCircle className="size-3.5" aria-hidden /> Remove
                          </button>
                        )}
                      </span>
                    </li>
                  );
                })}
                {s.links.every((l) => hidden.includes(l.href) && l.href !== ALWAYS_SHOWN) && (
                  <li className="px-2 py-1 text-xs text-muted-foreground">
                    All removed: this department is hidden.
                  </li>
                )}
              </ul>
            </li>
          ))}
        </ol>

        {removed.length > 0 && (
          <div className="mt-4 rounded-xl border border-dashed p-3">
            <p className="mb-2 text-xs font-semibold text-muted-foreground uppercase">
              Removed pages
            </p>
            <ul className="grid gap-0.5">
              {removed.map(({ link, section }) => (
                <li
                  key={link.href}
                  className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-sm"
                >
                  <span className="truncate text-muted-foreground">
                    {link.label}
                    <span className="ml-1.5 text-xs">· {section}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setHidden((h) => h.filter((x) => x !== link.href))}
                    className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-semibold text-primary hover:bg-primary/10"
                    aria-label={`Add ${link.label} back to the sidebar`}
                  >
                    <PlusCircle className="size-3.5" aria-hidden /> Add back
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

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
            Back to the usual sidebar
          </button>
        </div>
      </div>
    </div>,
    document.querySelector("[data-app-shell]") ?? document.body,
  );
}
