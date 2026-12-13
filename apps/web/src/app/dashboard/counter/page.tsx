import { getCounter } from "@obd/application";
import { CheckCircle2, ShoppingBasket, Undo2 } from "lucide-react";
import { notFound } from "next/navigation";
import { SellCard } from "@/components/counter/sell-card";
import { FormError } from "@/components/form-error";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/section/empty-state";
import { matches } from "@/components/section/list-toolbar";
import { LiveSearch } from "@/components/section/live-filters";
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

/**
 * The sales counter: every product with a Sell button. Each sale also counts as income, so the
 * day's takings are right without typing them again. Today's sales are listed beside it, with
 * Undo for a slip of the finger.
 */
export default async function CounterPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    error?: string;
    sold?: string;
    total?: string;
    undone?: string;
  }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  if (!access.permissions["sales.sale.record"]) notFound();
  const sp = await searchParams;
  const c = await getCounter(getDb(), actor, org.id, todayIn());
  const shown = c.products.filter((p) => matches(sp.q, p.name));
  const canManage = Boolean(access.permissions["finance.invoice.create"]);

  return (
    <div className="grid w-full gap-4">
      <PageHeader eyebrow="Sales" title="Sales counter" />
      <FormError message={sp.error} />
      {sp.sold && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-xl bg-[#e2f5ea] px-4 py-3 text-sm font-semibold text-[#13703f]"
        >
          <CheckCircle2 className="size-4" aria-hidden />
          Sold {sp.sold}
          {sp.total && ` · ${formatMoney(sp.total, c.currency)} added to income`}
        </p>
      )}
      {sp.undone && (
        <p
          role="status"
          className="rounded-xl bg-muted px-4 py-3 text-sm font-semibold text-muted-foreground"
        >
          Sale undone. Its income was taken off too.
        </p>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[1fr_340px]">
        <section className="grid gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <LiveSearch placeholder="Find a product" />
          </div>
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
          ) : shown.length === 0 ? (
            <EmptyState title="No product matches your search" />
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
              {shown.map((p) => (
                <SellCard
                  key={p.id}
                  id={p.id}
                  name={p.name}
                  price={p.price}
                  currency={c.currency}
                  image={itemImageUrl(p.id, p.imageVersion)}
                  soldToday={p.soldToday}
                  initials={initials(p.name)}
                  stockLeft={p.stockLeft}
                  lowStock={p.lowStock}
                />
              ))}
            </ul>
          )}
        </section>

        <Card className="xl:sticky xl:top-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShoppingBasket className="size-4 text-muted-foreground" aria-hidden /> Today
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <dl className="grid grid-cols-2 gap-3">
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
              <ul className="grid max-h-[55vh] gap-1 overflow-y-auto">
                {c.today.map((s) => (
                  <li
                    key={s.id}
                    className={cn(
                      "flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-muted/50",
                      s.undone && "opacity-50",
                    )}
                  >
                    <span className="w-11 shrink-0 text-xs text-muted-foreground tabular-nums">
                      {time(s.createdAt)}
                    </span>
                    <span className={cn("min-w-0 flex-1", s.undone && "line-through")}>
                      <span className="block truncate">
                        {s.quantity} × {s.itemName}
                      </span>
                      {s.soldBy && (
                        <span className="block truncate text-xs text-muted-foreground">
                          {s.soldBy}
                        </span>
                      )}
                    </span>
                    <span className="font-semibold tabular-nums">
                      {formatMoney(s.total, c.currency)}
                    </span>
                    {s.canUndo && (
                      <form action={undoSaleAction}>
                        <input type="hidden" name="saleId" value={s.id} />
                        <button
                          type="submit"
                          title="Undo this sale"
                          aria-label={`Undo ${s.quantity} × ${s.itemName}`}
                          className="flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                          <Undo2 className="size-3.5" aria-hidden />
                        </button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
