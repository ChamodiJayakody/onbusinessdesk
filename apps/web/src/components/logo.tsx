import { initials } from "@/lib/initials";
import { cn } from "@/lib/utils";

/** The "ob" tile and the wordmark. `tone` is the background it sits on. */
export function Logo({
  tone = "dark",
  compact = false,
  business,
  className,
}: {
  /** When set, the tile and the name are the business's own instead of the product's. */
  business?: { name: string; logoUrl: string | null };
  tone?: "dark" | "light";
  compact?: boolean; // just the tile (collapsed sidebar)
  className?: string;
}) {
  return (
    <span className={cn("flex min-w-0 items-center gap-2", className)}>
      {business?.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- a small private logo with a versioned URL
        <img src={business.logoUrl} alt="" className="size-8 rounded-md bg-white object-cover" />
      ) : (
        <span className="bg-brand-gradient flex size-8 items-center justify-center rounded-md text-sm font-extrabold text-white">
          {business ? initials(business.name) : "ob"}
        </span>
      )}
      <span
        className={cn(
          "truncate text-base font-bold tracking-tight",
          compact && "sr-only",
          tone === "dark" ? "text-frame-strong" : "text-foreground",
        )}
      >
        {business?.name ?? "onbusinessdesk"}
      </span>
    </span>
  );
}
