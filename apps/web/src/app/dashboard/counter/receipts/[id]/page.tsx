import { AppError, getReceipt } from "@obd/application";
import Link from "next/link";
import { notFound } from "next/navigation";
import { buttonVariants } from "@/components/ui/button-variants";
import { formatMoney } from "@/lib/money";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { ReceiptPrint } from "./auto-print";

const METHOD: Record<string, string> = {
  cash: "Cash",
  card: "Card",
  bank_transfer: "Bank transfer",
  online: "Online / QR",
  other: "Other",
};

/**
 * A sale's receipt, sized for a receipt printer (80 mm) and fine on A4 too. Opened from the
 * counter in a new tab; `?print=1` opens the print window straight away.
 */
export default async function ReceiptPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ print?: string }>;
}) {
  const { actor, org } = await requireActiveOrg();
  const { id } = await params;
  const { print } = await searchParams;
  let r;
  try {
    r = await getReceipt(getDb(), actor, org.id, id);
  } catch (e) {
    if (e instanceof AppError) notFound();
    throw e;
  }
  const money = (v: string) => formatMoney(v, r.currency);
  const when = r.createdAt.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Colombo",
  });

  return (
    <div className="grid justify-items-center gap-4 py-2">
      <div className="flex gap-2 print:hidden">
        <Link href="/dashboard/counter" className={buttonVariants({ variant: "outline" })}>
          Back to the counter
        </Link>
        <ReceiptPrint auto={print === "1" && !r.undone} />
      </div>

      <article
        data-receipt
        className="w-[80mm] max-w-full bg-white p-4 font-mono text-[12px] leading-snug text-black shadow-sm ring-1 ring-black/10 print:p-0 print:shadow-none print:ring-0"
      >
        <header className="grid justify-items-center gap-0.5 pb-2 text-center">
          {r.business.logo && (
            // eslint-disable-next-line @next/next/no-img-element -- the business's own small logo (a data URL)
            <img src={r.business.logo} alt="" className="mb-1 size-12 object-contain" />
          )}
          <strong className="text-[14px]">{r.business.name}</strong>
          {r.business.address && <span>{r.business.address}</span>}
          {r.business.phone && <span>Tel {r.business.phone}</span>}
          {r.business.tin && <span>TIN {r.business.tin}</span>}
        </header>
        <p className="flex justify-between border-y border-dashed border-black py-1">
          <span>{r.number}</span>
          <span>{when}</span>
        </p>
        {r.undone && (
          <p className="my-1 border border-black py-1 text-center font-bold">CANCELLED</p>
        )}
        <table className="my-2 w-full [&_td]:!border-0 [&_tr]:!border-0">
          <tbody>
            {r.lines.map((l, i) => (
              <tr key={i} className="align-top">
                <td className="py-0.5 pr-2">
                  {l.name}
                  <span className="block text-[11px]">
                    {l.quantity} × {money(l.unitPrice).replace(`${r.currency} `, "")}
                  </span>
                </td>
                <td className="py-0.5 text-right whitespace-nowrap">
                  {money(l.total).replace(`${r.currency} `, "")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="grid grid-cols-[1fr_auto] gap-x-2 border-t border-dashed border-black pt-1">
          {r.discount !== "0.00" && (
            <>
              <dt>Subtotal</dt>
              <dd className="text-right">{money(r.subtotal)}</dd>
              <dt>Discount</dt>
              <dd className="text-right">− {money(r.discount)}</dd>
            </>
          )}
          <dt className="text-[14px] font-bold">TOTAL</dt>
          <dd className="text-right text-[14px] font-bold">{money(r.total)}</dd>
          <dt>Paid by</dt>
          <dd className="text-right">{METHOD[r.method] ?? r.method}</dd>
          {r.tendered && (
            <>
              <dt>Cash</dt>
              <dd className="text-right">{money(r.tendered)}</dd>
              <dt>Change</dt>
              <dd className="text-right">{money(r.change ?? "0")}</dd>
            </>
          )}
        </dl>
        {(r.customer || r.soldBy || r.note) && (
          <p className="mt-2 grid gap-0.5 border-t border-dashed border-black pt-1">
            {r.customer && <span>Customer: {r.customer}</span>}
            {r.soldBy && <span>Served by: {r.soldBy}</span>}
            {r.note && <span>Note: {r.note}</span>}
          </p>
        )}
        <p className="mt-3 text-center">Thank you. Please come again.</p>
      </article>
    </div>
  );
}
