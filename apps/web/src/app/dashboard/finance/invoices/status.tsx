import type { InvoiceStatus } from "@obd/application";

const STYLES: Record<InvoiceStatus | "overdue", { label: string; className: string }> = {
  draft: { label: "Draft", className: "bg-muted text-muted-foreground" },
  issued: { label: "Issued", className: "bg-blue-100 text-blue-800" },
  partly_paid: { label: "Partly paid", className: "bg-amber-100 text-amber-800" },
  paid: { label: "Paid", className: "bg-green-100 text-green-800" },
  void: { label: "Void", className: "bg-muted text-muted-foreground line-through" },
  overdue: { label: "Overdue", className: "bg-red-100 text-red-800" },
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
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${s.className}`}>{s.label}</span>
  );
}
