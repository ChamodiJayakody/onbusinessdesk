import { invoiceHeading, type TemplateKind } from "@obd/domain";
import { initials } from "@/lib/initials";

/**
 * A small picture of an invoice drawn with a template's look, with sample figures, so people see
 * what they are choosing. Not a real invoice.
 */
export function TemplatePreview({
  business,
  logoUrl,
  kind,
  title,
  accent,
  showLogo,
  showAmountInWords,
  footer,
}: {
  business: string;
  logoUrl: string | null;
  kind: TemplateKind;
  title: string;
  accent: string | null;
  showLogo: boolean;
  showAmountInWords: boolean;
  footer: string | null;
}) {
  const tax = kind === "lk_vat";
  const color = accent ?? "var(--primary)";
  return (
    <div
      aria-hidden
      className="grid aspect-[1/1.3] w-full content-start gap-2 overflow-hidden rounded-md border bg-white p-3 text-[7px] leading-tight text-[#151a24] shadow-sm"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="grid gap-0.5">
          {showLogo &&
            (logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- the business's private logo
              <img src={logoUrl} alt="" className="mb-0.5 size-5 rounded-sm object-cover" />
            ) : (
              <span
                className="mb-0.5 flex size-5 items-center justify-center rounded-sm text-[6px] font-bold text-white"
                style={{ background: color }}
              >
                {initials(business)}
              </span>
            ))}
          <span className="text-[8px] font-bold">{business}</span>
          {tax && <span className="text-[#5a6372]">TIN: 123456789 · 12 Galle Rd, Colombo 3</span>}
        </div>
        <div className="text-right">
          <p className="text-[9px] font-extrabold" style={{ color }}>
            {invoiceHeading({ kind, title }, false)}
          </p>
          <p className="text-[#5a6372]">{tax ? "26OCT_MAIN_00001" : "INV-0001"}</p>
        </div>
      </div>
      <div className="flex justify-between gap-2">
        <div>
          <p className="font-bold text-[#5a6372]">BILL TO</p>
          <p className="font-semibold">Acme Ltd</p>
          {tax && <p className="text-[#5a6372]">TIN: 987654321</p>}
        </div>
        <div className="text-right text-[#5a6372]">
          <p>Invoice date 15/10/2026</p>
          {tax && <p>Date of supply 10/10/2026</p>}
          <p>Due 14/11/2026</p>
        </div>
      </div>
      <div className="grid gap-0.5 border-t pt-1" style={{ borderColor: color }}>
        <div className="flex justify-between">
          <span>Design work</span>
          <span>10,000.00</span>
        </div>
        <div className="flex justify-between">
          <span>Hosting (1 year)</span>
          <span>2,000.00</span>
        </div>
      </div>
      <div className="ml-auto grid w-3/5 gap-0.5 text-right">
        <div className="flex justify-between">
          <span>{tax ? "Value excl. VAT" : "Subtotal"}</span>
          <span>12,000.00</span>
        </div>
        <div className="flex justify-between">
          <span>{tax ? "VAT 18%" : "Tax"}</span>
          <span>2,160.00</span>
        </div>
        <div className="flex justify-between font-bold">
          <span>{tax ? "Total incl. VAT" : "Total"}</span>
          <span>LKR 14,160.00</span>
        </div>
      </div>
      {(tax || showAmountInWords) && (
        <p className="font-semibold">Sri Lanka Rupees Fourteen Thousand One Hundred Sixty Only</p>
      )}
      {footer && <p className="mt-auto border-t pt-1 text-center text-[#5a6372]">{footer}</p>}
    </div>
  );
}
