import type { EntryKind } from "@obd/application";
import { notFound } from "next/navigation";

/** URL segment → record kind. /dashboard/finance/expenses and /dashboard/finance/income. */
const KINDS = {
  expenses: { kind: "expense", title: "Expenses", one: "expense", contactLabel: "Supplier" },
  income: { kind: "income", title: "Income", one: "income", contactLabel: "From (client)" },
} as const satisfies Record<
  string,
  { kind: EntryKind; title: string; one: string; contactLabel: string }
>;

export type KindSegment = keyof typeof KINDS;

export function kindFromSegment(segment: string) {
  if (!(segment in KINDS)) notFound();
  return { segment: segment as KindSegment, ...KINDS[segment as KindSegment] };
}
