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
        className="flex max-w-full flex-wrap gap-1 rounded-xl border bg-muted/70 p-1"
      >
        {lists.map((t) => {
          const on = t.key === active;
          return (
            <Link
              key={t.key}
              href={t.href}
              aria-current={on ? "page" : undefined}
              className={cn(
                "flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-semibold transition-colors",
                on
                  ? "border-brand/50 bg-card text-foreground shadow-[0_1px_3px_rgb(23_24_28/0.08)]"
                  : "border-transparent text-muted-foreground hover:bg-card/60 hover:text-foreground",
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
            "inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-sm font-semibold transition-colors",
            create.key === active
              ? "bg-secondary text-secondary-foreground"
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
