import { listItems } from "@obd/application";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormError } from "@/components/form-error";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/section/empty-state";
import { ListToolbar, matches } from "@/components/section/list-toolbar";
import { SectionTabs, type SectionTab } from "@/components/section/section-tabs";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { itemImageUrl } from "@/lib/logo-url";
import { formatMoney } from "@/lib/money";
import { getDb } from "@/server/db";
import { listView } from "@/server/list-view";
import { requireActiveOrg } from "@/server/session";
import { archiveItemAction, createItemAction } from "./actions";
import { ItemFields } from "./item-fields";

const TABS = ["active", "archived", "new"] as const;
type Tab = (typeof TABS)[number];

export default async function ItemsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; q?: string; view?: string; error?: string }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  if (!access.permissions["finance.invoice.read"]) notFound();
  const sp = await searchParams;
  const view = await listView(sp.view, "items");
  const all = await listItems(getDb(), actor, org.id, { includeArchived: true });
  const wanted: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : "active";
  const tab: Tab = wanted === "new" && !all.canManage ? "active" : wanted;
  const base = "/dashboard/finance/items";
  const tabs: SectionTab[] = [
    {
      key: "active",
      label: "In use",
      href: base,
      count: all.items.filter((i) => !i.archived).length,
    },
    {
      key: "archived",
      label: "Archived",
      href: `${base}?tab=archived`,
      count: all.items.filter((i) => i.archived).length,
    },
    ...(all.canManage
      ? [{ key: "new", label: "New item", href: `${base}?tab=new`, create: true }]
      : []),
  ];
  const shown = all.items.filter(
    (i) => i.archived === (tab === "archived") && matches(sp.q, i.name, i.unit, i.description),
  );
  const price = (i: (typeof shown)[number]) =>
    `${formatMoney(i.unitPrice, all.currency)}${i.unit ? ` / ${i.unit}` : ""}`;
  const archiveButton = (i: (typeof shown)[number]) =>
    all.canManage && (
      <form action={archiveItemAction}>
        <input type="hidden" name="id" value={i.id} />
        <input type="hidden" name="archived" value={i.archived ? "false" : "true"} />
        <Button size="sm" variant="ghost">
          {i.archived ? "Restore" : "Archive"}
        </Button>
      </form>
    );

  return (
    <div className="grid w-full gap-4">
      <PageHeader
        eyebrow="Sales"
        title="Products & services"
        description="What you sell, with its price, so quotes and invoices take seconds to fill in."
      />
      <SectionTabs tabs={tabs} active={tab} />
      <FormError message={sp.error} />
      {tab === "new" ? (
        <Card className="max-w-3xl">
          <CardContent className="pt-6">
            <form action={createItemAction} className="grid gap-4">
              <ItemFields currency={all.currency} />
              <div className="flex gap-2">
                <Button type="submit">Save item</Button>
                <Button asChild variant="outline">
                  <Link href={base}>Cancel</Link>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : (
        <>
          <ListToolbar list="items" placeholder="Search products and services" view={view} />
          {shown.length === 0 ? (
            <EmptyState
              title={
                sp.q
                  ? "Nothing matches"
                  : tab === "archived"
                    ? "Nothing archived"
                    : "No products or services yet"
              }
              text={
                !sp.q && tab === "active"
                  ? "Add what you sell once, then pick it on any quote or invoice."
                  : undefined
              }
              action={
                all.canManage && !sp.q && tab === "active"
                  ? { label: "New item", href: `${base}?tab=new` }
                  : undefined
              }
            />
          ) : view === "cards" ? (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {shown.map((i) => (
                <li key={i.id} className="grid gap-2 rounded-lg border bg-card p-4">
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-3">
                      {itemImageUrl(i.id, i.imageVersion) && (
                        // eslint-disable-next-line @next/next/no-img-element -- small private picture
                        <img
                          src={itemImageUrl(i.id, i.imageVersion)!}
                          alt=""
                          className="size-11 shrink-0 rounded-lg border object-cover"
                        />
                      )}
                      <p className="font-bold">{i.name}</p>
                    </span>
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground uppercase">
                      {i.kind}
                    </span>
                  </div>
                  <p className="text-lg font-bold tabular-nums">{price(i)}</p>
                  <p className="text-xs text-muted-foreground">
                    {i.taxRate === "0" ? "No tax" : `Tax ${i.taxRate} %`}
                  </p>
                  {all.canManage && (
                    <div className="flex gap-1">
                      <Button asChild size="sm" variant="outline">
                        <Link href={`${base}/${i.id}`}>Edit</Link>
                      </Button>
                      {archiveButton(i)}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <div className="overflow-x-auto rounded-lg border bg-card">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Name</th>
                    <th className="px-4 py-2.5 font-semibold">Type</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Price</th>
                    <th className="px-4 py-2.5 font-semibold">Tax</th>
                    <th className="px-4 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {shown.map((i) => (
                    <tr key={i.id} className="hover:bg-muted/40">
                      <td className="px-4 py-2.5 font-semibold">{i.name}</td>
                      <td className="px-4 py-2.5 text-muted-foreground capitalize">{i.kind}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{price(i)}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {i.taxRate === "0" ? "—" : `${i.taxRate} %`}
                      </td>
                      <td className="px-4 py-2.5">
                        {all.canManage && (
                          <div className="flex justify-end gap-1">
                            <Button asChild size="sm" variant="outline">
                              <Link href={`${base}/${i.id}`}>Edit</Link>
                            </Button>
                            {archiveButton(i)}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
