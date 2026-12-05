import type { QuoteStatus } from "@obd/application";
import { cn } from "@/lib/utils";

const STYLES: Record<QuoteStatus | "expired", { label: string; className: string }> = {
  draft: { label: "Draft", className: "bg-muted text-muted-foreground" },
  sent: { label: "Sent", className: "bg-[#e6ecf4] text-[#1e3a5f]" },
  accepted: { label: "Accepted", className: "bg-[#e2f5ea] text-[#13703f]" },
  declined: { label: "Declined", className: "bg-[#ffe9ea] text-destructive" },
  expired: { label: "Expired", className: "bg-[#fff1dc] text-[#8a5200]" },
};

export function QuoteStatusBadge({ status, expired }: { status: QuoteStatus; expired: boolean }) {
  const s = STYLES[expired ? "expired" : status];
  return (
    <span
      className={cn(
        "inline-block rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap",
        s.className,
      )}
    >
      {s.label}
    </span>
  );
}
