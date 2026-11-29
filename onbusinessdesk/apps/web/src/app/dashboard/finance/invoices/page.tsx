import { INVOICE_VIEWS, listInvoices, listPayments, type InvoiceView } from "@obd/application";
import { notFound } from "next/navigation";
import { todayIn } from "@/lib/labels";
import { monthRange } from "@/lib/money";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { InvoiceListView } from "./invoice-list-view";

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; error?: string }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  if (!access.permissions["finance.invoice.read"]) notFound();
  const { view: wanted, error } = await searchParams;
  const view = (INVOICE_VIEWS as readonly string[]).includes(wanted ?? "")
    ? (wanted as InvoiceView)
    : "all";
  const today = todayIn();
  const db = getDb();
  const [list, payments] = await Promise.all([
    listInvoices(db, actor, org.id, view, today),
    access.permissions["finance.payment.read"]
      ? listPayments(db, actor, org.id, monthRange(today.slice(0, 7)))
      : null,
  ]);
  return (
    <InvoiceListView
      list={list}
      receivedThisMonth={payments?.total ?? null}
      view={view}
      error={error}
    />
  );
}
