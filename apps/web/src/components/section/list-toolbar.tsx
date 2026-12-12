import type { ListKey, ListView } from "@/lib/list-view";
import { LiveSearch } from "./live-filters";
import { ViewToggle } from "./view-toggle";

/**
 * Above every list: a search box that filters as you type, any filters (children), and the
 * table / cards switch.
 */
export function ListToolbar({
  placeholder,
  view,
  list,
  extra,
  children,
}: {
  placeholder: string;
  view: ListView;
  list: ListKey;
  /** Right side, before the view switch (e.g. the column chooser). */
  extra?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <LiveSearch placeholder={placeholder} />
      {children}
      <div className="ml-auto flex items-center gap-2">
        {extra}
        <ViewToggle view={view} list={list} />
      </div>
    </div>
  );
}

/** Case-insensitive match of a search text against any of the given values. */
export function matches(q: string | undefined, ...values: (string | null | undefined)[]) {
  const needle = q?.trim().toLowerCase();
  if (!needle) return true;
  return values.some((v) => v?.toLowerCase().includes(needle));
}
