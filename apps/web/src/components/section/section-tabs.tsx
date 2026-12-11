import { Plus } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export type SectionTab = {
  key: string;
  label: string;
  href: string;
  count?: number;
  /** The "create" tab: drawn as a button at the end of the row. */
  create?: boolean;
};

/**
 * The sub-sections of a section (for example Projects: Active, Completed, Archived, New project).
 * Lists come first; the form to create something is its own tab, never the first thing on the page.
 */
export function SectionTabs({ tabs, active }: { tabs: SectionTab[]; active: string }) {
  const lists = tabs.filter((t) => !t.create);
  const create = tabs.find((t) => t.create);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <nav
        aria-label="Sub-sections"
        className="flex max-w-full flex-wrap gap-1 rounded-full border border-white/80 bg-white/50 p-1 shadow-[inset_0_1px_0_rgb(255_255_255/0.9)]"
      >
        {lists.map((t) => {
          const on = t.key === active;
          return (
            <Link
              key={t.key}
              href={t.href}
              aria-current={on ? "page" : undefined}
              className={cn(
                "flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm transition-colors",
                on
                  ? "border-white bg-white font-medium text-foreground shadow-[0_4px_14px_rgb(0_0_0/0.06)]"
                  : "border-transparent text-muted-foreground hover:bg-white/60 hover:text-foreground",
              )}
            >
              {t.label}
              {t.count !== undefined && (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-px text-[11px] tabular-nums",
                    on ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                  )}
                >
                  {t.count}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      {create && (
        <Link
          href={create.href}
          aria-current={create.key === active ? "page" : undefined}
          className={cn(
            "inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-sm font-medium transition-colors",
            create.key === active
              ? "border border-white bg-white text-foreground shadow-[0_4px_14px_rgb(0_0_0/0.06)]"
              : "bg-primary text-primary-foreground hover:bg-primary/90",
          )}
        >
          <Plus className="size-4" aria-hidden />
          {create.label}
        </Link>
      )}
    </div>
  );
}
