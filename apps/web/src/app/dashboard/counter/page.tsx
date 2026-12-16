import { getCounter } from "@obd/application";
import { CheckCircle2, Printer, ShoppingBasket, Undo2 } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Till } from "@/components/counter/till";
import { FormError } from "@/components/form-error";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/section/empty-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { initials } from "@/lib/initials";
import { todayIn } from "@/lib/labels";
import { itemImageUrl } from "@/lib/logo-url";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { undoSaleAction } from "./actions";

const time = (d: Date) =>
  d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Colombo" });

const METHOD: Record<string, string> = {
  cash: "Cash",
  card: "Card",
  bank_transfer: "Bank transfer",
  online: "Online / QR",
  other: "Other",
};

/**
 * The sales counter: a till. Tap products into the basket, take off a discount, choose how the
 * customer paid and charge. Each sale gets a numbered receipt that can be printed, and counts as
 * income, so the day's takings are right without typing them again. Today's sales are listed
 * below, with Print and Undo.
 */
export default async function CounterPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    receipt?: string;
    change?: string;
    undone?: string;
  }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  if (!access.permissions["sales.sale.record"]) notFound();
  const sp = await searchParams;
  const c = await getCounter(getDb(), actor, org.id, todayIn());
  const done = sp.receipt ? c.today.find((r) => r.id === sp.receipt) : undefined;
  const canManage = Boolean(access.permissions["finance.invoice.create"]);

  return (
    <div className="grid w-full gap-4">
      <PageHeader eyebrow="Sales" title="Sales counter" />
      <FormError message={sp.error} />
      {done && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-[#e2f5ea] px-4 py-3 text-sm text-[#13703f]"
        >
          <CheckCircle2 className="size-5" aria-hidden />
          <span className="font-semibold">
            Sale {done.number} done · {formatMoney(done.total, c.currency)}
          </span>
          {sp.change && Number(sp.change) > 0 && (
            <span className="text-base font-bold">
              Give change: {formatMoney(sp.change, c.currency)}
            </span>
          )}
          <Link
            href={`/dashboard/counter/receipts/${done.id}?print=1`}
            target="_blank"
            className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-full bg-[#13703f] px-3.5 text-sm font-semibold text-white hover:bg-[#0f5a32]"
          >
            <Printer className="size-4" aria-hidden /> Print receipt
          </Link>
        </div>
      )}
      {sp.undone && (
        <p
          role="status"
          className="rounded-xl bg-muted px-4 py-3 text-sm font-semibold text-muted-foreground"
        >
          Sale undone. Its income was taken off and the stock put back.
        </p>
      )}

      {c.products.length === 0 ? (
        <EmptyState
          title="No products to sell yet"
          text="Add products (not services) to your price list and they appear here."
          action={
            canManage
              ? { label: "Add a product", href: "/dashboard/finance/items?tab=new" }
              : undefined
          }
        />
      ) : (
        <Till
          key={sp.receipt ?? "new"}
          products={c.products}
          currency={c.currency}
          customers={c.customers}
          images={Object.fromEntries(
            c.products.map((p) => [p.id, itemImageUrl(p.id, p.imageVersion)]),
          )}
          initials={Object.fromEntries(c.products.map((p) => [p.id, initials(p.name)]))}
        />
      )}

      <div>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShoppingBasket className="size-4 text-muted-foreground" aria-hidden /> Today&apos;s
              sales
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <dl className="grid max-w-md grid-cols-2 gap-3">
              <div className="rounded-xl bg-muted/60 p-3">
                <dt className="text-xs text-muted-foreground">Takings</dt>
                <dd className="text-xl font-semibold tabular-nums">
                  {formatMoney(c.todayTotal, c.currency)}
                </dd>
              </div>
              <div className="rounded-xl bg-muted/60 p-3">
                <dt className="text-xs text-muted-foreground">Items sold</dt>
                <dd className="text-xl font-semibold tabular-nums">{c.todayItems}</dd>
              </div>
            </dl>
            {c.today.length === 0 ? (
              <p className="text-sm text-muted-foreground">No sales yet today.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left">
                      <th>Time</th>
                      <th>Receipt</th>
                      <th>Items</th>
                      <th>Paid by</th>
                      <th className="text-right">Total</th>
                      <th>
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {c.today.map((s) => (
                      <tr key={s.id} className={cn(s.undone && "opacity-50")}>
                        <td className="text-muted-foreground tabular-nums">{time(s.createdAt)}</td>
                        <td className="font-medium whitespace-nowrap">
                          {s.number}
                          {s.undone && (
                            <span className="ml-1.5 text-xs text-destructive">undone</span>
                          )}
                        </td>
                        <td className={cn("max-w-[28rem]", s.undone && "line-through")}>
                          <span className="line-clamp-1">{s.summary}</span>
                          <span className="block text-xs text-muted-foreground">
                            {[s.customer, s.soldBy].filter(Boolean).join(" · ")}
                          </span>
                        </td>
                        <td className="whitespace-nowrap">{METHOD[s.method] ?? s.method}</td>
                        <td className="text-right font-semibold whitespace-nowrap tabular-nums">
                          {formatMoney(s.total, c.currency)}
                        </td>
                        <td>
                          <span className="flex justify-end gap-1">
                            <Link
                              href={`/dashboard/counter/receipts/${s.id}?print=1`}
                              target="_blank"
                              title="Print receipt"
                              aria-label={`Print receipt ${s.number}`}
                              className="flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                            >
                              <Printer className="size-3.5" aria-hidden />
                            </Link>
                            {s.canUndo && (
                              <form action={undoSaleAction}>
                                <input type="hidden" name="receiptId" value={s.id} />
                                <button
                                  type="submit"
                                  title="Undo this sale"
                                  aria-label={`Undo sale ${s.number}`}
                                  className="flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                                >
                                  <Undo2 className="size-3.5" aria-hidden />
                                </button>
                              </form>
                            )}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
