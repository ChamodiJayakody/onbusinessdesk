import { Search } from "lucide-react";
import type { ListView } from "@/lib/list-view";
import { ViewToggle } from "./view-toggle";

/**
 * Above every list: a search box (a plain GET form, so it works without JavaScript and keeps the
 * tab) and the table / cards switch.
 */
export function ListToolbar({
  q,
  placeholder,
  view,
  keep = {},
  children,
}: {
  q?: string;
  placeholder: string;
  view: ListView;
  /** Other address values to keep when searching (the tab, the month…). */
  keep?: Record<string, string | undefined>;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <form role="search" className="relative min-w-[200px] flex-1 sm:max-w-xs">
        {Object.entries(keep).map(([k, v]) =>
          v ? <input key={k} type="hidden" name={k} value={v} /> : null,
        )}
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder={placeholder}
          aria-label={placeholder}
          className="h-9 w-full rounded-md border border-input bg-card pr-3 pl-9 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
        />
      </form>
      {children}
      <span className="ml-auto" />
      <ViewToggle view={view} />
    </div>
  );
}

/** Case-insensitive match of a search text against any of the given values. */
export function matches(q: string | undefined, ...values: (string | null | undefined)[]) {
  const needle = q?.trim().toLowerCase();
  if (!needle) return true;
  return values.some((v) => v?.toLowerCase().includes(needle));
}
