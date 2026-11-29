import { cn } from "@/lib/utils";

/** The "ob" tile and the wordmark. `tone` is the background it sits on. */
export function Logo({
  tone = "dark",
  compact = false,
  className,
}: {
  tone?: "dark" | "light";
  compact?: boolean; // just the tile (collapsed sidebar)
  className?: string;
}) {
  return (
    <span className={cn("flex items-center gap-2", className)}>
      <span className="bg-brand-gradient flex size-8 items-center justify-center rounded-md text-sm font-extrabold text-white">
        ob
      </span>
      <span
        className={cn(
          "text-base font-bold tracking-tight",
          compact && "sr-only",
          tone === "dark" ? "text-white" : "text-foreground",
        )}
      >
        onbusinessdesk
      </span>
    </span>
  );
}
