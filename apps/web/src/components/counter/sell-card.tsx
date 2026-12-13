"use client";

import { Minus, Plus } from "lucide-react";
import { useState } from "react";
import { recordSaleAction } from "@/app/dashboard/counter/actions";
import { cn } from "@/lib/utils";

/**
 * One product at the counter: its picture, price and how many went today, with a quantity and
 * one big Sell button. The button is disabled while the sale is saving, so a double tap can't
 * sell twice.
 */
export function SellCard({
  id,
  name,
  price,
  currency,
  image,
  soldToday,
  initials,
  stockLeft = null,
  lowStock = false,
}: {
  id: string;
  name: string;
  price: string;
  currency: string;
  image: string | null;
  soldToday: number;
  initials: string;
  /** Stock left when it's counted (null: not counted). */
  stockLeft?: number | null;
  lowStock?: boolean;
}) {
  const [qty, setQty] = useState(1);
  const out = stockLeft !== null && stockLeft <= 0;
  const max = stockLeft === null ? 999 : Math.max(1, Math.min(999, stockLeft));
  const [busy, setBusy] = useState(false);
  const step = (by: number) => setQty((q) => Math.min(max, Math.max(1, q + by)));
  const money = (v: string) =>
    `${currency} ${Number(v).toLocaleString("en-LK", { minimumFractionDigits: 2 })}`;

  return (
    <li className="grid gap-3 rounded-2xl border bg-card p-4">
      <div className="flex items-center gap-3">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element -- a small private picture with a versioned URL
          <img src={image} alt="" className="size-16 shrink-0 rounded-xl border object-cover" />
        ) : (
          <span
            aria-hidden
            className="flex size-16 shrink-0 items-center justify-center rounded-xl bg-secondary text-lg font-bold text-secondary-foreground"
          >
            {initials}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 font-semibold">{name}</p>
          <p className="text-sm text-muted-foreground tabular-nums">{money(price)}</p>
        </div>
      </div>
      <p className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium">
        <span className={soldToday > 0 ? "text-primary" : "text-muted-foreground"}>
          {soldToday > 0 ? `${soldToday} sold today` : "None sold today"}
        </span>
        {stockLeft !== null && (
          <span
            className={cn(
              "rounded-full px-2 py-0.5 font-semibold",
              out
                ? "bg-destructive/10 text-destructive"
                : lowStock
                  ? "bg-[#fff1d6] text-[#8a5300]"
                  : "bg-muted text-muted-foreground",
            )}
          >
            {out ? "Out of stock" : `${stockLeft} left`}
          </span>
        )}
      </p>
      <form
        action={recordSaleAction}
        onSubmit={() => setBusy(true)}
        className="flex items-center gap-2"
      >
        <input type="hidden" name="itemId" value={id} />
        <input type="hidden" name="name" value={name} />
        <div className="flex h-11 items-center rounded-full border bg-card">
          <button
            type="button"
            onClick={() => step(-1)}
            disabled={qty <= 1}
            aria-label={`One fewer ${name}`}
            className="flex size-11 items-center justify-center rounded-full text-muted-foreground hover:text-foreground disabled:opacity-30"
          >
            <Minus className="size-4" aria-hidden />
          </button>
          <input
            name="quantity"
            value={qty}
            onChange={(e) => {
              const n = Number(e.target.value.replace(/\D/g, ""));
              setQty(Number.isFinite(n) && n > 0 ? Math.min(max, n) : 1);
            }}
            inputMode="numeric"
            aria-label={`How many ${name}`}
            className="w-10 bg-transparent text-center text-base font-semibold tabular-nums outline-none"
          />
          <button
            type="button"
            onClick={() => step(1)}
            disabled={qty >= max}
            aria-label={`One more ${name}`}
            className="flex size-11 items-center justify-center rounded-full text-muted-foreground hover:text-foreground disabled:opacity-30"
          >
            <Plus className="size-4" aria-hidden />
          </button>
        </div>
        <button
          type="submit"
          disabled={busy || out}
          className="h-11 flex-1 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60"
        >
          {out ? "Out of stock" : busy ? "Saving…" : `Sell ${qty}`}
        </button>
      </form>
    </li>
  );
}
