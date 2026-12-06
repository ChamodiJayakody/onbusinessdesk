/**
 * Invoice templates. Two are built in and can't be changed: "Standard invoice" and "Sri Lanka tax
 * invoice (VAT)". A business can save its own, each based on one of those two kinds. The kind decides
 * the legal layout (a tax invoice always says "TAX INVOICE", shows both TINs, the date of supply,
 * the three VAT amounts and the IRD serial number); the rest is the look.
 */

export const TEMPLATE_KINDS = ["standard", "lk_vat"] as const;
export type TemplateKind = (typeof TEMPLATE_KINDS)[number];

export type InvoiceTemplate = {
  /** "standard", "lk_vat", or a saved template's id. */
  key: string;
  name: string;
  kind: TemplateKind;
  /** Shown as the heading on standard invoices ("Invoice", "Bill"…). Tax invoices ignore it. */
  title: string;
  /** #rrggbb for the heading and lines, or null for the business's own primary colour. */
  accentColor: string | null;
  showLogo: boolean;
  showAmountInWords: boolean;
  /** Put in the notes of new invoices made with this template. */
  defaultNotes: string | null;
  /** A line at the bottom of every page, e.g. bank details or "Thank you". */
  footer: string | null;
  builtIn: boolean;
};

/** The parts of a template that are frozen into an invoice when it is issued. */
export type TemplateSnapshot = Omit<InvoiceTemplate, "defaultNotes" | "builtIn">;

export const BUILT_IN_TEMPLATES: readonly InvoiceTemplate[] = [
  {
    key: "standard",
    name: "Standard invoice",
    kind: "standard",
    title: "Invoice",
    accentColor: null,
    showLogo: true,
    showAmountInWords: false,
    defaultNotes: null,
    footer: null,
    builtIn: true,
  },
  {
    key: "lk_vat",
    name: "Sri Lanka tax invoice (VAT)",
    kind: "lk_vat",
    title: "Tax invoice",
    accentColor: null,
    showLogo: true,
    showAmountInWords: true,
    defaultNotes: null,
    footer: null,
    builtIn: true,
  },
];

export const isTemplateKind = (v: unknown): v is TemplateKind =>
  typeof v === "string" && (TEMPLATE_KINDS as readonly string[]).includes(v);

export const builtInTemplate = (key: string) => BUILT_IN_TEMPLATES.find((t) => t.key === key);

export function snapshotOf(t: InvoiceTemplate): TemplateSnapshot {
  const { defaultNotes: _n, builtIn: _b, ...look } = t;
  return look;
}

/** The big heading: "TAX INVOICE" for tax invoices (as the IRD format requires), else the title. */
export function invoiceHeading(t: Pick<InvoiceTemplate, "kind" | "title">, draft: boolean): string {
  const title = t.kind === "lk_vat" ? "TAX INVOICE" : t.title.trim().toUpperCase() || "INVOICE";
  return draft ? `DRAFT ${title}` : title;
}
