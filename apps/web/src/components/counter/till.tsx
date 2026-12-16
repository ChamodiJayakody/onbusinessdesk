"use client";

import type { CounterProduct } from "@obd/application";
import { Minus, Plus, Search, ShoppingCart, Trash2, X } from "lucide-react";
import { useActionState, useMemo, useState } from "react";
import { completeSaleAction, type TillState } from "@/app/dashboard/counter/actions";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectClass } from "@/lib/labels";
import { cn } from "@/lib/utils";

/** How a customer can pay at the till (same keys as the server). */
const METHODS = [
  ["cash", "Cash"],
  ["card", "Card"],
  ["bank_transfer", "Bank transfer"],
  ["online", "Online / QR"],
  ["other", "Other"],
] as const;
type Method = (typeof METHODS)[number][0];

/** The server's sum: price × quantity plus tax, rounded half up to the cent. */
function lineMinor(unitMinor: bigint, qty: number, taxBp: number) {
  const net = unitMinor * BigInt(qty);
  return net + (net * BigInt(taxBp) + 5000n) / 10000n;
}

/** "500" or "10%" off the subtotal, as the server works it out. Null: can't be read yet. */
function discountOf(raw: string, subtotal: bigint): bigint | null {
  const t = raw.trim().replace(/,/g, "");
  if (!t) return 0n;
  if (t.endsWith("%")) {
    const m = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(t.slice(0, -1).trim());
    if (!m) return null;
    const bp = BigInt(m[1]!) * 100n + BigInt(((m[2] ?? "") + "00").slice(0, 2));
    if (bp > 10000n) return null;
    return (subtotal * bp + 5000n) / 10000n;
  }
  return toMinor(t);
}

/** "1250.5" → 125050n; null when it isn't a plain amount. */
function toMinor(raw: string): bigint | null {
  const m = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(raw.trim().replace(/,/g, ""));
  if (!m) return null;
  return BigInt(m[1]!) * 100n + BigInt(((m[2] ?? "") + "00").slice(0, 2));
}

/**
 * The till: tap products to put them in the basket, change quantities, take off a discount,
 * choose who it's for and how they paid, then Charge. For cash, typing what the customer handed
 * over shows the change to give. The same exact sums as the server, so the total never jumps.
 */
export function Till({
  products,
  currency,
  customers,
  images,
  initials,
}: {
  products: CounterProduct[];
  currency: string;
  customers: { id: string; name: string }[];
  /** Picture URL per product id (null: none). */
  images: Record<string, string | null>;
  initials: Record<string, string>;
}) {
  const [query, setQuery] = useState("");
  const [basket, setBasket] = useState<{ id: string; qty: number }[]>([]);
  const [discount, setDiscount] = useState("");
  const [method, setMethod] = useState<Method>("cash");
  const [tendered, setTendered] = useState("");
  const [customer, setCustomer] = useState("");
  const [note, setNote] = useState("");
  const [state, action, pending] = useActionState<TillState, FormData>(completeSaleAction, {});

  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const fmt = (minor: bigint) =>
    `${currency} ${(Number(minor) / 100).toLocaleString("en-LK", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  const q = query.trim().toLowerCase();
  const shown = q ? products.filter((p) => p.name.toLowerCase().includes(q)) : products;
  const inBasket = (id: string) => basket.find((b) => b.id === id)?.qty ?? 0;
  const maxFor = (p: CounterProduct) => (p.stockLeft === null ? 0 : Math.max(0, p.stockLeft));

  const add = (p: CounterProduct, by = 1) =>
    setBasket((b) => {
      const cur = b.find((x) => x.id === p.id);
      const next = Math.min(maxFor(p), (cur?.qty ?? 0) + by);
      if (next <= 0) return b.filter((x) => x.id !== p.id);
      return cur
        ? b.map((x) => (x.id === p.id ? { ...x, qty: next } : x))
        : [...b, { id: p.id, qty: next }];
    });
  const setQty = (p: CounterProduct, qty: number) =>
    setBasket((b) =>
      b.map((x) => (x.id === p.id ? { ...x, qty: Math.max(1, Math.min(maxFor(p), qty || 1)) } : x)),
    );
  const remove = (id: string) => setBasket((b) => b.filter((x) => x.id !== id));
  const clear = () => {
    setBasket([]);
    setDiscount("");
    setTendered("");
    setCustomer("");
    setNote("");
  };

  const lines = basket
    .map((b) => {
      const p = byId.get(b.id);
      return p ? { p, qty: b.qty, total: lineMinor(BigInt(p.unitMinor), b.qty, p.taxBp) } : null;
    })
    .filter((l) => l !== null);
  const subtotal = lines.reduce((s, l) => s + l.total, 0n);
  const off = discountOf(discount, subtotal);
  const discountBad = off === null || off > subtotal;
  const total = subtotal - (discountBad ? 0n : off!);
  const given = method === "cash" && tendered.trim() ? toMinor(tendered) : null;
  const change = given !== null && given >= total ? given - total : null;
  const shortBy = given !== null && given < total ? total - given : null;
  const items = lines.reduce((n, l) => n + l.qty, 0);

  const sale = JSON.stringify({
    lines: lines.map((l) => ({ itemId: l.p.id, quantity: l.qty })),
    discount,
    paymentMethod: method,
    tendered: method === "cash" ? tendered : "",
    contactId: customer,
    note,
  });

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[1fr_380px]">
      {/* the products */}
      <section className="grid gap-3">
        <label className="relative block max-w-sm">
          <span className="sr-only">Find a product</span>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a product"
            className="h-9 w-full rounded-full border border-input bg-card pr-3 pl-9 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
          />
        </label>
        {shown.length === 0 ? (
          <p className="rounded-2xl border bg-card p-6 text-center text-sm text-muted-foreground">
            No product matches your search.
          </p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
            {shown.map((p) => {
              // not in Inventory: can't be sold until its stock is counted there
              const notListed = p.stockLeft === null;
              const out = notListed || p.stockLeft! <= 0;
              const n = inBasket(p.id);
              const full = n >= maxFor(p);
              const img = images[p.id];
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    disabled={out || full}
                    onClick={() => add(p)}
                    aria-label={`Add ${p.name} to the sale`}
                    className={cn(
                      "relative grid w-full gap-2 rounded-2xl border bg-card p-3 text-left transition",
                      "hover:border-primary/50 hover:shadow-sm active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-55",
                      n > 0 && "border-primary ring-2 ring-primary/20",
                    )}
                  >
                    {n > 0 && (
                      <span className="absolute top-2 right-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground tabular-nums">
                        {n}
                      </span>
                    )}
                    {img ? (
                      // eslint-disable-next-line @next/next/no-img-element -- a small private picture with a versioned URL
                      <img
                        src={img}
                        alt=""
                        className="h-24 w-full rounded-xl border object-cover"
                      />
                    ) : (
                      <span
                        aria-hidden
                        className="flex h-24 w-full items-center justify-center rounded-xl bg-secondary text-xl font-bold text-secondary-foreground"
                      >
                        {initials[p.id]}
                      </span>
                    )}
                    <span className="line-clamp-2 min-h-10 text-sm font-semibold">{p.name}</span>
                    <span className="flex items-center justify-between gap-1 text-xs">
                      <span className="font-semibold tabular-nums">
                        {fmt(lineMinor(BigInt(p.unitMinor), 1, p.taxBp))}
                      </span>
                      {notListed ? (
                        <span
                          title="Turn on stock counting for it in Inventory"
                          className="rounded-full bg-muted px-1.5 py-0.5 font-semibold text-muted-foreground"
                        >
                          Not in Inventory
                        </span>
                      ) : (
                        <span
                          className={cn(
                            "rounded-full px-1.5 py-0.5 font-semibold",
                            out
                              ? "bg-destructive/10 text-destructive"
                              : p.lowStock
                                ? "bg-[#fff1d6] text-[#8a5300]"
                                : "bg-muted text-muted-foreground",
                          )}
                        >
                          {out ? "Out" : `${p.stockLeft} left`}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* the sale */}
      <form
        action={action}
        className="grid gap-3 rounded-2xl border bg-card p-4 xl:sticky xl:top-4"
      >
        <input type="hidden" name="sale" value={sale} />
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold">
            <ShoppingCart className="size-4 text-muted-foreground" aria-hidden /> Sale
            {items > 0 && (
              <span className="text-sm font-normal text-muted-foreground">· {items} items</span>
            )}
          </h2>
          {basket.length > 0 && (
            <Button type="button" variant="ghost" size="sm" onClick={clear}>
              <X className="size-3.5" aria-hidden /> Clear
            </Button>
          )}
        </div>

        {lines.length === 0 ? (
          <p className="rounded-xl bg-muted/50 px-3 py-6 text-center text-sm text-muted-foreground">
            Tap a product to add it to the sale.
          </p>
        ) : (
          <ul className="grid max-h-[38vh] gap-1 overflow-y-auto">
            {lines.map((l) => (
              <li
                key={l.p.id}
                className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1 rounded-lg px-1 py-1.5"
              >
                <span className="truncate text-sm font-medium">{l.p.name}</span>
                <span className="text-right text-sm font-semibold tabular-nums">
                  {fmt(l.total)}
                </span>
                <span className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`One fewer ${l.p.name}`}
                    onClick={() => add(l.p, -1)}
                    className="flex size-7 items-center justify-center rounded-full border hover:bg-muted"
                  >
                    <Minus className="size-3.5" aria-hidden />
                  </button>
                  <input
                    aria-label={`How many ${l.p.name}`}
                    inputMode="numeric"
                    value={l.qty}
                    onChange={(e) => setQty(l.p, Number(e.target.value.replace(/\D/g, "")))}
                    className="h-7 w-12 rounded-lg border border-input bg-background text-center text-sm tabular-nums"
                  />
                  <button
                    type="button"
                    aria-label={`One more ${l.p.name}`}
                    disabled={l.qty >= maxFor(l.p)}
                    onClick={() => add(l.p)}
                    className="flex size-7 items-center justify-center rounded-full border hover:bg-muted disabled:opacity-40"
                  >
                    <Plus className="size-3.5" aria-hidden />
                  </button>
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${l.p.name}`}
                  onClick={() => remove(l.p.id)}
                  className="justify-self-end text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-3.5" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}

        <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 border-t pt-3 text-sm tabular-nums">
          <dt className="text-muted-foreground">Subtotal</dt>
          <dd className="text-right">{fmt(subtotal)}</dd>
          <dt className="self-center">
            <Label htmlFor="till-discount" className="font-normal text-muted-foreground">
              Discount
            </Label>
          </dt>
          <dd className="text-right">
            <Input
              id="till-discount"
              value={discount}
              onChange={(e) => setDiscount(e.target.value)}
              placeholder="500 or 10%"
              aria-invalid={discountBad || undefined}
              className="h-8 w-32 text-right"
            />
          </dd>
          {!discountBad && off! > 0n && (
            <>
              <dt className="text-muted-foreground">You save</dt>
              <dd className="text-right">− {fmt(off!)}</dd>
            </>
          )}
          <dt className="pt-1 text-base font-semibold">Total</dt>
          <dd className="pt-1 text-right text-2xl font-bold">{fmt(total)}</dd>
        </dl>
        {discountBad && (
          <p className="text-xs text-destructive">
            Enter the discount as an amount or a percentage, no more than the sale.
          </p>
        )}

        <fieldset className="grid gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">Paid by</legend>
          <div className="flex flex-wrap gap-1.5">
            {METHODS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={method === key}
                onClick={() => setMethod(key)}
                className={cn(
                  "h-8 rounded-full border px-3 text-sm font-medium transition",
                  method === key
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-background hover:bg-muted",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </fieldset>

        {method === "cash" && (
          <div className="grid grid-cols-[1fr_auto] items-end gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="till-cash">Cash received (optional)</Label>
              <Input
                id="till-cash"
                inputMode="decimal"
                value={tendered}
                onChange={(e) => setTendered(e.target.value)}
                placeholder="e.g. 5000"
              />
            </div>
            <p className="pb-2 text-right text-sm tabular-nums">
              {change !== null ? (
                <>
                  <span className="block text-xs text-muted-foreground">Change</span>
                  <strong className="text-lg">{fmt(change)}</strong>
                </>
              ) : shortBy !== null ? (
                <span className="text-destructive">{fmt(shortBy)} short</span>
              ) : null}
            </p>
          </div>
        )}

        {customers.length > 0 && (
          <div className="grid gap-1.5">
            <Label htmlFor="till-customer">Customer (optional)</Label>
            <select
              id="till-customer"
              value={customer}
              onChange={(e) => setCustomer(e.target.value)}
              className={selectClass}
            >
              <option value="">Walk-in customer</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">Add a note</summary>
          <Input
            aria-label="Note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={300}
            placeholder="e.g. Deliver on Friday"
            className="mt-2"
          />
        </details>

        <FormError message={state.error} />
        <Button
          type="submit"
          size="lg"
          disabled={pending || lines.length === 0 || discountBad || shortBy !== null}
          className="h-12 text-base"
        >
          {pending ? "Saving…" : lines.length === 0 ? "Charge" : `Charge ${fmt(total)}`}
        </Button>
      </form>
    </div>
  );
}
