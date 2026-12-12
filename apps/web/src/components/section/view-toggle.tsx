"use client";

import { LayoutGrid, Rows3 } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { rememberView, type ListKey, type ListView } from "@/lib/list-view";
import { cn } from "@/lib/utils";

/**
 * Table or cards. The choice is remembered for this list and the current tab,
 * search and filters stay as they are.
 */
export function ViewToggle({ view, list }: { view: ListView; list: ListKey }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const choose = (next: ListView) => {
    rememberView(list, next);
    const q = new URLSearchParams(params.toString());
    q.set("view", next);
    router.replace(`${pathname}?${q.toString()}`, { scroll: false });
  };

  const btn = (v: ListView, label: string, Icon: typeof Rows3) => (
    <button
      type="button"
      onClick={() => choose(v)}
      aria-pressed={view === v}
      title={label}
      className={cn(
        "flex h-8 items-center gap-1.5 rounded-[5px] px-2.5 text-xs font-semibold transition-colors",
        view === v
          ? "bg-card text-foreground shadow-sm"
          : "text-muted-foreground hover:text-foreground",
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {label}
    </button>
  );

  return (
    <div role="group" aria-label="Show as" className="flex rounded-md bg-muted p-0.5">
      {btn("table", "Table", Rows3)}
      {btn("cards", "Cards", LayoutGrid)}
    </div>
  );
}
