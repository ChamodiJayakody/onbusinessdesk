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
    <span className={cn("flex items-center gap-2.5", className)}>
      <span className="bg-brand-gradient flex size-9 items-center justify-center rounded-[11px] text-[15px] font-extrabold text-white shadow-[0_6px_18px_rgb(76_99_255/0.45)]">
        ob
      </span>
      <span
        className={cn(
          "text-[17px] font-bold tracking-tight",
          compact && "sr-only",
          tone === "dark" ? "text-white" : "text-foreground",
        )}
      >
        onbusinessdesk
      </span>
    </span>
  );
}
