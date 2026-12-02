import type { InvoiceStatus } from "@obd/application";
import { cn } from "@/lib/utils";

/** Status colours: blue issued, amber partly paid, green paid, red overdue, grey draft/void. */
const STYLES: Record<InvoiceStatus | "overdue", { label: string; className: string }> = {
  draft: { label: "Draft", className: "bg-muted text-muted-foreground" },
  issued: { label: "Issued", className: "bg-[#e6ecf4] text-[#1e3a5f]" },
  partly_paid: { label: "Partly paid", className: "bg-[#fff1dc] text-[#8a5200]" },
  paid: { label: "Paid", className: "bg-[#e2f5ea] text-[#13703f]" },
  void: { label: "Void", className: "bg-muted text-muted-foreground line-through" },
  overdue: { label: "Overdue", className: "bg-[#ffe9ea] text-destructive" },
};

export function InvoiceStatusBadge({
  status,
  overdue,
}: {
  status: InvoiceStatus;
  overdue: boolean;
}) {
  const s = STYLES[overdue ? "overdue" : status];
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
