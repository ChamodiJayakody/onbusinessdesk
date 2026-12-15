import {
  getInventory,
  listContacts,
  listStockMoves,
  type StockMove,
  type StockRow,
} from "@obd/application";
import { AlertTriangle, PackageCheck, PackageMinus, PackagePlus, Settings2 } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormError } from "@/components/form-error";
import { Modal } from "@/components/modal";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/section/empty-state";
import { matches } from "@/components/section/list-toolbar";
import { LiveSearch, LiveSelect } from "@/components/section/live-filters";
import { SectionTabs } from "@/components/section/section-tabs";
import { Notice } from "@/components/time/time-bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { initials } from "@/lib/initials";
import { fieldClass, selectClass, todayIn } from "@/lib/labels";
import { itemImageUrl } from "@/lib/logo-url";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { adjustStockAction, receiveStockAction, stockSettingsAction } from "./actions";

const STATE: Record<StockRow["state"], { label: string; className: string }> = {
  ok: { label: "In stock", className: "bg-[#e2f5ea] text-[#13703f]" },
  low: { label: "Running low", className: "bg-[#fff1d6] text-[#8a5300]" },
  out: { label: "Out of stock", className: "bg-destructive/10 text-destructive" },
  untracked: { label: "Not counted", className: "bg-muted text-muted-foreground" },
};

const MOVE: Record<StockMove["kind"], string> = {
  in: "Stock in",
  sale: "Sold at the counter",
  invoice: "Sold on an invoice",
  undo: "Put back",
  adjust: "Recount",
};

/**
 * Logistics → Inventory: how many of each product there are, what's running low, and every
 * change (stock in, sales, recounts). Receive, recount and warning levels open as pop-ups.
 */
export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    q?: string;
    state?: string;
    do?: string;
    item?: string;
    error?: string;
    message?: string;
  }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  if (!access.permissions["logistics.stock.read"]) notFound();
  const sp = await searchParams;
  const db = getDb();
  const inv = await getInventory(db, actor, org.id);
  const tab = sp.tab === "history" ? "history" : "stock";
  const moves = tab === "history" ? await listStockMoves(db, actor, org.id) : [];
  const action =
    inv.canManage && ["receive", "count", "settings"].includes(sp.do ?? "") ? sp.do : null;
  const target = action ? inv.products.find((p) => p.id === sp.item) : undefined;
  const suppliers =
    action === "receive" && access.permissions["crm.contact.read"]
      ? (await listContacts(db, actor, org.id)).filter((c) => c.kind === "supplier")
      : [];
  const shown = inv.products.filter(
    (p) => matches(sp.q, p.name) && (!sp.state || p.state === sp.state),
  );
  const shownMoves = moves.filter((m) => matches(sp.q, m.itemName, m.note, m.supplierName));
  const link = (what: string, id: string) => `/dashboard/inventory?do=${what}&item=${id}`;

  return (
    <div className="grid w-full gap-4">
      <PageHeader eyebrow="Logistics" title="Inventory" />
      <SectionTabs
        tabs={[
          {
            key: "stock",
            label: "Stock",
            href: "/dashboard/inventory",
            count: inv.products.length,
          },
          { key: "history", label: "History", href: "/dashboard/inventory?tab=history" },
        ]}
        active={tab}
      />
      {!action && <FormError message={sp.error} />}
      <Notice message={sp.message} />

      {(inv.low > 0 || inv.out > 0) && tab === "stock" && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-xl bg-[#fff1d6] px-4 py-3 text-sm font-semibold text-[#8a5300]"
        >
          <AlertTriangle className="size-4" aria-hidden />
          {[inv.out > 0 && `${inv.out} out of stock`, inv.low > 0 && `${inv.low} running low`]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <LiveSearch placeholder={tab === "stock" ? "Find a product" : "Find in history"} />
        {tab === "stock" && (
          <LiveSelect
            name="state"
            label="Stock"
            anyLabel="All products"
            options={[
              { value: "low", label: "Running low" },
              { value: "out", label: "Out of stock" },
              { value: "ok", label: "In stock" },
              { value: "untracked", label: "Not counted" },
            ]}
          />
        )}
      </div>

      {tab === "stock" &&
        (inv.products.length === 0 ? (
          <EmptyState
            title="No products yet"
            text="Add products to your price list, then receive stock for them here."
            action={
              access.permissions["finance.invoice.create"]
                ? { label: "Add a product", href: "/dashboard/finance/items?tab=new" }
                : undefined
            }
          />
        ) : shown.length === 0 ? (
          <EmptyState title="Nothing matches" />
        ) : (
          <div className="overflow-x-auto rounded-lg border bg-card">
            <table className="w-full text-sm">
              <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Product</th>
                  <th className="px-4 py-2.5 text-right font-semibold">On hand</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Warn below</th>
                  <th className="px-4 py-2.5 font-semibold">Stock</th>
                  <th className="px-4 py-2.5 font-semibold">Last change</th>
                  {inv.canManage && <th className="px-4 py-2.5" />}
                </tr>
              </thead>
              <tbody className="divide-y">
                {shown.map((p) => {
                  const img = itemImageUrl(p.id, p.imageVersion);
                  return (
                    <tr key={p.id} className="hover:bg-muted/40">
                      <td className="px-4 py-2">
                        <span className="flex items-center gap-3">
                          {img ? (
                            // eslint-disable-next-line @next/next/no-img-element -- small private picture
                            <img
                              src={img}
                              alt=""
                              className="size-9 rounded-lg border object-cover"
                            />
                          ) : (
                            <span
                              aria-hidden
                              className="flex size-9 items-center justify-center rounded-lg bg-secondary text-xs font-bold text-secondary-foreground"
                            >
                              {initials(p.name)}
                            </span>
                          )}
                          <span className="font-semibold">{p.name}</span>
                        </span>
                      </td>
                      <td className="px-4 py-2 text-right text-base font-semibold tabular-nums">
                        {p.tracked ? (
                          <>
                            {p.onHand}
                            {p.unit && (
                              <span className="ml-1 text-xs font-normal text-muted-foreground">
                                {p.unit}
                              </span>
                            )}
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-4 py-2 text-right text-muted-foreground tabular-nums">
                        {p.lowStockAt ?? "—"}
                      </td>
                      <td className="px-4 py-2">
                        <span
                          className={cn(
                            "rounded-full px-2.5 py-0.5 text-xs font-semibold",
                            STATE[p.state].className,
                          )}
                        >
                          {STATE[p.state].label}
                        </span>
                      </td>
                      <td className="px-4 py-2 whitespace-nowrap text-muted-foreground tabular-nums">
                        {p.lastMoveOn ?? "—"}
                      </td>
                      {inv.canManage && (
                        <td className="px-4 py-2">
                          <span className="flex justify-end gap-1">
                            <Link
                              href={link("receive", p.id)}
                              scroll={false}
                              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                            >
                              <PackagePlus className="size-3.5" aria-hidden /> Stock in
                            </Link>
                            <Link
                              href={link("count", p.id)}
                              scroll={false}
                              className="inline-flex h-8 items-center gap-1.5 rounded-full border bg-card px-3 text-xs font-semibold hover:bg-muted"
                            >
                              <PackageCheck className="size-3.5" aria-hidden /> Recount
                            </Link>
                            <Link
                              href={link("settings", p.id)}
                              scroll={false}
                              aria-label={`Stock settings for ${p.name}`}
                              title="Warning level"
                              className="inline-flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                            >
                              <Settings2 className="size-4" aria-hidden />
                            </Link>
                          </span>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}

      {tab === "history" &&
        (shownMoves.length === 0 ? (
          <EmptyState
            title="No stock changes yet"
            text="Stock coming in, sales, invoices and recounts appear here."
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border bg-card">
            <table className="w-full text-sm">
              <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Date</th>
                  <th className="px-4 py-2.5 font-semibold">Product</th>
                  <th className="px-4 py-2.5 font-semibold">What</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Change</th>
                  <th className="px-4 py-2.5 font-semibold">Details</th>
                  <th className="px-4 py-2.5 font-semibold">By</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {shownMoves.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-2 whitespace-nowrap text-muted-foreground tabular-nums">
                      {m.movedOn}
                    </td>
                    <td className="px-4 py-2 font-semibold">{m.itemName}</td>
                    <td className="px-4 py-2">
                      <span className="inline-flex items-center gap-1.5">
                        {m.quantity > 0 ? (
                          <PackagePlus className="size-3.5 text-[#13703f]" aria-hidden />
                        ) : (
                          <PackageMinus className="size-3.5 text-muted-foreground" aria-hidden />
                        )}
                        {MOVE[m.kind]}
                      </span>
                    </td>
                    <td
                      className={cn(
                        "px-4 py-2 text-right font-semibold tabular-nums",
                        m.quantity > 0 ? "text-[#13703f]" : "text-foreground",
                      )}
                    >
                      {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                    </td>
                    <td className="max-w-[320px] px-4 py-2 text-muted-foreground">
                      {[
                        m.supplierName && `from ${m.supplierName}`,
                        m.cost && `cost ${formatMoney(m.cost, inv.currency)}`,
                        m.note,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap text-muted-foreground">
                      {m.by ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {action === "receive" && target && (
        <Modal title={`Stock in: ${target.name}`} closeHref="/dashboard/inventory">
          <FormError message={sp.error} />
          <form action={receiveStockAction} className="grid gap-4">
            <input type="hidden" name="itemId" value={target.id} />
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="quantity">How many came in</Label>
                <Input id="quantity" name="quantity" inputMode="numeric" required autoFocus />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="movedOn">Date</Label>
                <Input id="movedOn" name="movedOn" type="date" defaultValue={todayIn()} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="supplierId">From</Label>
                <select id="supplierId" name="supplierId" className={selectClass}>
                  <option value="">No supplier</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cost">What you paid ({inv.currency}, optional)</Label>
                <Input id="cost" name="cost" inputMode="decimal" placeholder="e.g. 12500" />
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="note">Note (optional)</Label>
              <textarea id="note" name="note" rows={2} maxLength={500} className={fieldClass} />
            </div>
            <p className="text-xs text-muted-foreground">
              What you paid is also added to expenses (Stock purchases), so the books match.
            </p>
            <div className="flex gap-2">
              <Button type="submit">Add to stock</Button>
              <Button asChild variant="outline">
                <Link href="/dashboard/inventory" scroll={false}>
                  Cancel
                </Link>
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {action === "count" && target && (
        <Modal title={`Recount: ${target.name}`} closeHref="/dashboard/inventory">
          <FormError message={sp.error} />
          <form action={adjustStockAction} className="grid gap-4">
            <input type="hidden" name="itemId" value={target.id} />
            <p className="text-sm text-muted-foreground">
              {target.tracked
                ? `The app counts ${target.onHand}. Enter how many are really there.`
                : "Enter how many are there now; counting starts from this number."}
            </p>
            <div className="grid gap-2">
              <Label htmlFor="counted">How many you have now</Label>
              <Input
                id="counted"
                name="counted"
                inputMode="numeric"
                defaultValue={target.tracked ? String(target.onHand) : ""}
                required
                autoFocus
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="note">Why</Label>
              <Input
                id="note"
                name="note"
                required
                minLength={2}
                maxLength={500}
                placeholder="e.g. Recount, two damaged, first count"
              />
            </div>
            <div className="flex gap-2">
              <Button type="submit">Save count</Button>
              <Button asChild variant="outline">
                <Link href="/dashboard/inventory" scroll={false}>
                  Cancel
                </Link>
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {action === "settings" && target && (
        <Modal title={`Stock settings: ${target.name}`} closeHref="/dashboard/inventory">
          <FormError message={sp.error} />
          <form action={stockSettingsAction} className="grid gap-4">
            <input type="hidden" name="itemId" value={target.id} />
            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                name="trackStock"
                defaultChecked={target.tracked}
                className="mt-0.5 size-4 accent-primary"
              />
              <span>
                <span className="font-semibold">Count stock for this product</span>
                <span className="block text-muted-foreground">
                  The counter shows how many are left and won&apos;t sell more than there are.
                </span>
              </span>
            </label>
            <div className="grid gap-2">
              <Label htmlFor="lowStockAt">Warn when this many or fewer are left</Label>
              <Input
                id="lowStockAt"
                name="lowStockAt"
                inputMode="numeric"
                defaultValue={target.lowStockAt === null ? "" : String(target.lowStockAt)}
                placeholder="Leave empty for no warning"
              />
            </div>
            <div className="flex gap-2">
              <Button type="submit">Save</Button>
              <Button asChild variant="outline">
                <Link href="/dashboard/inventory" scroll={false}>
                  Cancel
                </Link>
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
