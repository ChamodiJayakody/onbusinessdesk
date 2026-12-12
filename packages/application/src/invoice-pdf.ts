import { formatMoney, invoiceHeading } from "@obd/domain";
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import type { InvoiceDetail } from "./invoices";
import type { QuoteDetail } from "./quotes";

/**
 * The invoice as a PDF file (A4). Two steps, so each can be tested on its own:
 *  1. invoicePdfModel: decides WHAT goes on the page (plain strings, no drawing).
 *  2. renderInvoicePdf: draws the model with pdf-lib, wrapping long descriptions and
 *     starting new pages when the lines don't fit.
 * Uses the built-in Helvetica font, which only has Latin characters: anything else
 * (e.g. Sinhala) is printed as "?" for now. See toPdfText.
 */

export type InvoicePdfModel = {
  fileName: string; // "INV-0001.pdf" or "draft-invoice.pdf"
  heading: string; // "INVOICE" or "DRAFT INVOICE"
  number: string | null;
  business: string;
  /** Lines under the business name: TIN, address, phone (tax invoices). */
  businessLines?: string[];
  billTo: string[]; // client name, then email and phone if known
  billToLabel?: string; // "BILL TO" unless set
  project: string | null;
  dates: [label: string, value: string][];
  rows: { description: string; quantity: string; unitPrice: string; tax: string; amount: string }[];
  totals: { label: string; value: string; bold: boolean }[];
  notes: string | null;
  /** The total written out, under the totals (tax invoices). */
  inWords?: string | null;
  /** Colour for the heading and the table lines (#rrggbb). */
  accent?: string | null;
  /** The business logo as PNG bytes, drawn top left. */
  logo?: Uint8Array | null;
  /** A line at the bottom of every page. */
  footer?: string | null;
  banner: string | null; // a red line across the top, e.g. for a void invoice
};

export function invoicePdfModel(inv: InvoiceDetail): InvoicePdfModel {
  const money = (amount: string) => formatMoney(amount, inv.currency);
  const owes = inv.status === "issued" || inv.status === "partly_paid";
  // Tax invoices name the three amounts the IRD format asks for
  const totals = inv.taxInvoice
    ? [
        { label: "Value of supply (excl. VAT)", value: money(inv.subtotal), bold: false },
        { label: "VAT", value: money(inv.tax), bold: false },
        { label: "Total (incl. VAT)", value: money(inv.total), bold: true },
      ]
    : [
        { label: "Subtotal", value: money(inv.subtotal), bold: false },
        { label: "Tax", value: money(inv.tax), bold: false },
        { label: "Total", value: money(inv.total), bold: true },
      ];
  if (inv.paid !== "0.00") totals.push({ label: "Paid", value: money(inv.paid), bold: false });
  if (owes) totals.push({ label: "Balance due", value: money(inv.balance), bold: true });

  return {
    fileName: inv.number ? `${inv.number}.pdf` : "draft-invoice.pdf",
    heading: invoiceHeading(inv.look, inv.status === "draft"),
    accent: inv.look.accentColor,
    footer: inv.look.footer,
    number: inv.number,
    business: inv.seller.name || inv.business,
    businessLines: inv.taxInvoice
      ? [
          inv.seller.tin ? `TIN: ${inv.seller.tin}` : null,
          inv.seller.address,
          inv.seller.phone ? `Tel: ${inv.seller.phone}` : null,
        ].filter((v): v is string => Boolean(v))
      : [],
    billTo: (inv.taxInvoice
      ? [
          inv.buyer.name,
          inv.buyer.tin ? `TIN: ${inv.buyer.tin}` : "TIN: not provided",
          inv.buyer.address,
          inv.contactEmail,
        ]
      : [inv.contactName, inv.contactEmail, inv.contactPhone]
    ).filter((v): v is string => Boolean(v)),
    project: inv.projectName,
    dates: [
      ["Invoice date", inv.issueDate ?? "Not issued yet"],
      ...(inv.taxInvoice
        ? ([["Date of supply", inv.supplyDate ?? inv.issueDate ?? "On issue"]] as [
            string,
            string,
          ][])
        : []),
      ["Due date", inv.dueDate],
    ],
    // tax invoices always show it; other templates when they ask for it
    inWords: inv.taxInvoice || inv.look.showAmountInWords ? inv.totalInWords : null,
    rows: inv.lines.map((l) => ({
      description: l.description,
      quantity: l.quantity,
      unitPrice: money(l.unitPrice),
      tax: l.taxRate === "0" ? "-" : `${l.taxRate} %`,
      amount: money(l.subtotal),
    })),
    totals,
    notes: inv.notes,
    banner:
      inv.status === "void"
        ? `VOID - ${inv.voidReason ?? ""}`.trim()
        : inv.status === "paid"
          ? "PAID IN FULL"
          : inv.status === "draft"
            ? "DRAFT - not a valid invoice until it is issued"
            : null,
  };
}

/**
 * The built-in PDF fonts can only draw Latin-1 characters. Everything else becomes "?",
 * and tabs or line breaks become spaces, so drawing never fails on unexpected input.
 */
export function toPdfText(text: string): string {
  return Array.from(text.replace(/[\t\r\n]+/g, " "))
    .map((ch) => {
      const code = ch.codePointAt(0)!;
      return (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) ? ch : "?";
    })
    .join("");
}

// ---------- drawing ----------

const A4 = { width: 595.28, height: 841.89 };
const MARGIN = 50;
const INK = rgb(0.1, 0.1, 0.1);
const MUTED = rgb(0.4, 0.4, 0.4);
const RED = rgb(0.75, 0.1, 0.1);
const RULE = rgb(0.85, 0.85, 0.85);

/** Splits text into lines no wider than `width` (long words are cut). */
export function wrapText(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  const fits = (s: string) => font.widthOfTextAtSize(s, size) <= width;
  for (const word of toPdfText(text).split(" ").filter(Boolean)) {
    let w = word;
    while (!fits(w)) {
      // a single word wider than the column: cut it
      let cut = w.length - 1;
      while (cut > 1 && !fits(w.slice(0, cut))) cut--;
      if (line) {
        lines.push(line);
        line = "";
      }
      lines.push(w.slice(0, cut));
      w = w.slice(cut);
    }
    const candidate = line ? `${line} ${w}` : w;
    if (fits(candidate)) line = candidate;
    else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

/**
 * The invoice as a PDF. `logoPng` is the business logo (a PNG data URL); it is drawn when the
 * invoice's template shows the logo.
 */
export async function renderInvoicePdf(
  inv: InvoiceDetail,
  logoPng: string | null = null,
): Promise<Uint8Array> {
  const prefix = "data:image/png;base64,";
  const logo =
    inv.look.showLogo && logoPng?.startsWith(prefix)
      ? Uint8Array.from(Buffer.from(logoPng.slice(prefix.length), "base64"))
      : null;
  return renderDocumentPdf({ ...invoicePdfModel(inv), logo });
}

/** "#1e3a5f" → a pdf-lib colour; anything else → the default ink. */
function hexColor(hex: string | null | undefined) {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return INK;
  const n = (i: number) => parseInt(hex.slice(i, i + 2), 16) / 255;
  return rgb(n(1), n(3), n(5));
}

/** The quote as a PDF: the same layout as an invoice, titled QUOTATION. */
export function quotePdfModel(q: QuoteDetail): InvoicePdfModel {
  const money = (amount: string) => formatMoney(amount, q.currency);
  return {
    fileName: q.number ? `${q.number}.pdf` : "draft-quote.pdf",
    heading: q.status === "draft" ? "DRAFT QUOTATION" : "QUOTATION",
    number: q.number,
    business: q.business,
    billToLabel: "PREPARED FOR",
    billTo: [q.contactName, q.contactEmail, q.contactPhone].filter((v): v is string => Boolean(v)),
    project: q.projectName,
    dates: [
      ["Date", q.issueDate ?? "Not sent yet"],
      ["Valid until", q.validUntil],
    ],
    rows: q.lines.map((l) => ({
      description: l.description,
      quantity: l.quantity,
      unitPrice: money(l.unitPrice),
      tax: l.taxRate === "0" ? "-" : `${l.taxRate} %`,
      amount: money(l.subtotal),
    })),
    totals: [
      { label: "Subtotal", value: money(q.subtotal), bold: false },
      { label: "Tax", value: money(q.tax), bold: false },
      { label: "Total", value: money(q.total), bold: true },
    ],
    notes: q.notes,
    banner:
      q.status === "draft"
        ? "DRAFT - not sent to the client yet"
        : q.status === "declined"
          ? "DECLINED"
          : q.expired
            ? "EXPIRED"
            : null,
  };
}

/** The quote as a PDF; `logoPng` is the business logo (a PNG data URL), drawn when given. */
export async function renderQuotePdf(
  q: QuoteDetail,
  logoPng: string | null = null,
): Promise<Uint8Array> {
  const prefix = "data:image/png;base64,";
  const logo = logoPng?.startsWith(prefix)
    ? Uint8Array.from(Buffer.from(logoPng.slice(prefix.length), "base64"))
    : null;
  return renderDocumentPdf({ ...quotePdfModel(q), logo });
}

/** Draws an invoice or quote model on A4 pages. */
export async function renderDocumentPdf(model: InvoicePdfModel): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(
    toPdfText(
      `${model.heading.toLowerCase().replace(/^./, (c) => c.toUpperCase())} ${model.number ?? ""}`.trim(),
    ),
  );
  doc.setAuthor(toPdfText(model.business));
  doc.setCreator("onbusinessdesk.com");
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  let page: PDFPage = doc.addPage([A4.width, A4.height]);
  let y = A4.height - MARGIN;
  const right = A4.width - MARGIN;

  const text = (
    s: string,
    x: number,
    opts: { size?: number; font?: PDFFont; color?: typeof INK; align?: "left" | "right" } = {},
  ) => {
    const size = opts.size ?? 10;
    const font = opts.font ?? regular;
    const t = toPdfText(s);
    const drawX = opts.align === "right" ? x - font.widthOfTextAtSize(t, size) : x;
    page.drawText(t, { x: drawX, y, size, font, color: opts.color ?? INK });
  };
  const rule = () =>
    page.drawLine({ start: { x: MARGIN, y }, end: { x: right, y }, thickness: 0.5, color: RULE });

  // Table columns: description takes what's left of the width.
  const cols = { qty: right - 275, price: right - 175, tax: right - 110, amount: right };
  const descWidth = cols.qty - 40 - MARGIN;
  const tableHeader = () => {
    text("Description", MARGIN, { size: 9, font: bold, color: MUTED });
    text("Qty", cols.qty, { size: 9, font: bold, color: MUTED, align: "right" });
    text("Unit price", cols.price, { size: 9, font: bold, color: MUTED, align: "right" });
    text("Tax", cols.tax, { size: 9, font: bold, color: MUTED, align: "right" });
    text("Amount", cols.amount, { size: 9, font: bold, color: MUTED, align: "right" });
    y -= 6;
    rule();
    y -= 14;
  };
  /** Starts a new page if `needed` points don't fit above the bottom margin. */
  const ensure = (needed: number, repeatHeader = false) => {
    if (y - needed >= MARGIN + 20) return;
    page = doc.addPage([A4.width, A4.height]);
    y = A4.height - MARGIN;
    text(`${model.number ?? model.heading} (continued)`, MARGIN, { size: 9, color: MUTED });
    y -= 24;
    if (repeatHeader) tableHeader();
  };

  // ---- banner ----
  if (model.banner) {
    text(model.banner, MARGIN, {
      size: 11,
      font: bold,
      color: model.banner === "PAID IN FULL" ? INK : RED,
    });
    y -= 24;
  }

  // ---- header ----
  const accent = hexColor(model.accent);
  if (model.logo) {
    try {
      const img = await doc.embedPng(model.logo);
      page.drawImage(img, { x: MARGIN, y: y - 40, width: 48, height: 48 });
      y -= 58; // the business name goes under the logo
    } catch {
      // a logo that can't be read is simply left out
    }
  }
  text(model.business, MARGIN, { size: 18, font: bold });
  text(model.heading, right, { size: 20, font: bold, align: "right", color: accent });
  y -= 22;
  if (model.number) text(model.number, right, { size: 12, align: "right" });
  for (const line of model.businessLines ?? []) {
    text(line, MARGIN, { size: 9, color: MUTED });
    y -= 12;
  }
  y -= model.businessLines?.length ? 24 : 36;

  // ---- bill to + dates ----
  const top = y;
  text(model.billToLabel ?? "BILL TO", MARGIN, { size: 8, font: bold, color: MUTED });
  y -= 14;
  for (const [i, line] of model.billTo.entries()) {
    text(line, MARGIN, { size: 10, font: i === 0 ? bold : regular });
    y -= 13;
  }
  if (model.project) {
    text(`Project: ${model.project}`, MARGIN, { size: 9, color: MUTED });
    y -= 13;
  }
  const leftBottom = y;
  y = top;
  for (const [label, value] of model.dates) {
    text(label, right - 90, { size: 9, color: MUTED, align: "right" });
    text(value, right, { size: 10, align: "right" });
    y -= 14;
  }
  y = Math.min(leftBottom, y) - 20;

  // ---- lines ----
  tableHeader();
  for (const row of model.rows) {
    const descLines = wrapText(row.description, regular, 10, descWidth);
    ensure(descLines.length * 13 + 6, true);
    text(row.quantity, cols.qty, { align: "right" });
    text(row.unitPrice, cols.price, { align: "right" });
    text(row.tax, cols.tax, { align: "right" });
    text(row.amount, cols.amount, { align: "right" });
    for (const line of descLines) {
      text(line, MARGIN);
      y -= 13;
    }
    y -= 5;
  }
  rule();
  y -= 18;

  // ---- totals ----
  ensure(model.totals.length * 16);
  for (const t of model.totals) {
    const font = t.bold ? bold : regular;
    text(t.label, right - 130, { font, align: "right" });
    text(t.value, right, { font, align: "right" });
    y -= 16;
  }

  // ---- total in words ----
  if (model.inWords) {
    y -= 6;
    const wordLines = wrapText(model.inWords, regular, 9, right - MARGIN);
    ensure(wordLines.length * 12 + 6);
    for (const line of wordLines) {
      text(line, MARGIN, { size: 9, font: bold });
      y -= 12;
    }
  }

  // ---- notes ----
  if (model.notes) {
    y -= 14;
    const noteLines = wrapText(model.notes, regular, 9, right - MARGIN);
    ensure(noteLines.length * 12 + 14);
    text("NOTES", MARGIN, { size: 8, font: bold, color: MUTED });
    y -= 13;
    for (const line of noteLines) {
      ensure(12);
      text(line, MARGIN, { size: 9, color: MUTED });
      y -= 12;
    }
  }

  // ---- footer on every page ----
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    const label = `Page ${i + 1} of ${pages.length}`;
    p.drawText(label, {
      x: right - regular.widthOfTextAtSize(label, 8),
      y: MARGIN / 2,
      size: 8,
      font: regular,
      color: MUTED,
    });
  });

  // ---- footer on every page ----
  if (model.footer) {
    const line = toPdfText(model.footer).slice(0, 160);
    for (const pg of doc.getPages()) {
      const w = regular.widthOfTextAtSize(line, 8);
      pg.drawText(line, {
        x: (A4.width - w) / 2,
        y: MARGIN / 2,
        size: 8,
        font: regular,
        color: MUTED,
      });
    }
  }
  return doc.save();
}
