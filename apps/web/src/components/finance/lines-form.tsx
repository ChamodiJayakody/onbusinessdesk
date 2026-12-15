"use client";

import type { Contact, Item, ProjectSummary } from "@obd/application";
import {
  invoiceTotals,
  lineAmounts,
  parseQuantity,
  parseTaxRate,
  parseUnitPrice,
} from "@obd/domain";
import { useActionState, useState } from "react";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectClass } from "@/lib/labels";
import { formatMoney } from "@/lib/money";

export type LinesFormState = { error?: string };

/** What an existing draft brings into the form. */
export type LinesFormRecord = {
  id: string;
  contactId: string;
  projectId: string | null;
  date: string;
  notes: string | null;
  lines: {
    description: string;
    quantity: string;
    unitPrice: string;
    taxRate: string;
    itemId?: string | null;
  }[];
};

type Row = {
  key: number;
  /** The product or service it was picked from (products come out of stock when invoiced). */
  itemId: string;
  description: string;
  quantity: string;
  unitPrice: string;
  taxRate: string;
};

let nextKey = 1;
const emptyRow = (): Row => ({
  key: nextKey++,
  itemId: "",
  description: "",
  quantity: "1",
  unitPrice: "",
  taxRate: "",
});

/** The same exact arithmetic the server uses. A row that can't be read yet counts as nothing. */
function preview(rows: Row[]) {
  const amounts = rows.map((r) => {
    try {
      return lineAmounts(
        parseQuantity(r.quantity),
        parseUnitPrice(r.unitPrice),
        parseTaxRate(r.taxRate),
      );
    } catch {
      return null;
    }
  });
  const totals = invoiceTotals(amounts.filter((a) => a !== null));
  return { amounts, totals };
}

const cents = (minor: bigint) => {
  const s = (minor < 0n ? -minor : minor).toString().padStart(3, "0");
  return `${s.slice(0, -2)}.${s.slice(-2)}`;
};

/**
 * The form for a quote or an invoice draft: client, project, a date, the lines and notes.
 * Lines can be typed or picked from the business's products and services. Totals are worked out
 * as you type with the same exact arithmetic the server uses.
 */
export function LinesForm({
  kind,
  save,
  record: invoice,
  contacts,
  projects,
  projectRequired,
  currency,
  defaultDate,
  items = [],
  top,
  defaultNotes,
}: {
  kind: "invoice" | "quote";
  save: (prev: LinesFormState, formData: FormData) => Promise<LinesFormState>;
  record?: LinesFormRecord;
  contacts: Contact[];
  projects: ProjectSummary[];
  projectRequired: boolean;
  currency: string;
  defaultDate: string;
  items?: Item[];
  /** Extra fields shown first (the invoice's template and date of supply). */
  top?: React.ReactNode;
  /** Notes a new record starts with (from the chosen template). */
  defaultNotes?: string | null;
}) {
  const [state, action, pending] = useActionState<LinesFormState, FormData>(save, {});
  const dateName = kind === "quote" ? "validUntil" : "dueDate";
  const dateLabel = kind === "quote" ? "Valid until" : "Due date";
  const [rows, setRows] = useState<Row[]>(() =>
    invoice?.lines.length
      ? invoice.lines.map((l) => ({
          key: nextKey++,
          itemId: l.itemId ?? "",
          description: l.description,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          taxRate: l.taxRate === "0" ? "" : l.taxRate,
        }))
      : [emptyRow()],
  );
  const { amounts, totals } = preview(rows);
  const change = (key: number, field: keyof Omit<Row, "key">, value: string) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, [field]: value } : r)));

  return (
    <form action={action} className="grid gap-4">
      {invoice && <input type="hidden" name="id" value={invoice.id} />}
      <FormError message={state.error} />
      {top}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="grid gap-2">
          <Label htmlFor="contactId">Client</Label>
          <select
            id="contactId"
            name="contactId"
            required
            defaultValue={invoice?.contactId ?? ""}
            className={selectClass}
          >
            <option value="" disabled>
              Choose a client
            </option>
            {contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.kind === "supplier" ? " (supplier)" : ""}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="projectId">Project{projectRequired ? "" : " (optional)"}</Label>
          <select
            id="projectId"
            name="projectId"
            required={projectRequired}
            defaultValue={invoice?.projectId ?? ""}
            className={selectClass}
          >
            {!projectRequired && <option value="">None</option>}
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor={dateName}>{dateLabel}</Label>
          <Input
            id={dateName}
            name={dateName}
            type="date"
            required
            defaultValue={invoice?.date ?? defaultDate}
          />
        </div>
      </div>

      <div className="grid gap-2">
        <div className="hidden gap-2 text-xs font-medium text-muted-foreground sm:grid sm:grid-cols-[1fr_5rem_8rem_5rem_8rem_2rem]">
          <span>Description</span>
          <span>Qty</span>
          <span>Unit price</span>
          <span>Tax %</span>
          <span className="text-right">Amount</span>
          <span />
        </div>
        {rows.map((r, i) => (
          <div
            key={r.key}
            className="grid grid-cols-[1fr_1fr] gap-2 border-b pb-2 sm:grid-cols-[1fr_5rem_8rem_5rem_8rem_2rem] sm:border-0 sm:pb-0"
          >
            <input type="hidden" name="lineItemId" value={r.itemId} />
            <Input
              name="lineDescription"
              aria-label={`Line ${i + 1} description`}
              placeholder="What you did or sold"
              value={r.description}
              onChange={(e) => change(r.key, "description", e.target.value)}
              maxLength={300}
              className="col-span-2 sm:col-span-1"
            />
            <Input
              name="lineQuantity"
              aria-label={`Line ${i + 1} quantity`}
              inputMode="decimal"
              value={r.quantity}
              onChange={(e) => change(r.key, "quantity", e.target.value)}
            />
            <Input
              name="lineUnitPrice"
              aria-label={`Line ${i + 1} unit price`}
              inputMode="decimal"
              placeholder="0.00"
              value={r.unitPrice}
              onChange={(e) => change(r.key, "unitPrice", e.target.value)}
            />
            <Input
              name="lineTaxRate"
              aria-label={`Line ${i + 1} tax rate`}
              inputMode="decimal"
              placeholder="0"
              list="common-tax-rates"
              value={r.taxRate}
              onChange={(e) => change(r.key, "taxRate", e.target.value)}
            />
            <span className="self-center text-right text-sm tabular-nums">
              {amounts[i] ? cents(amounts[i].total) : "—"}
            </span>
            <button
              type="button"
              aria-label={`Remove line ${i + 1}`}
              disabled={rows.length === 1}
              onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
              className="self-center text-muted-foreground hover:text-destructive disabled:opacity-30"
            >
              ✕
            </button>
          </div>
        ))}
        <datalist id="common-tax-rates">
          <option value="18">VAT 18 %</option>
          <option value="2.5">SSCL 2.5 %</option>
          <option value="0">No tax</option>
        </datalist>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={rows.length >= 100}
            onClick={() => setRows((rs) => [...rs, emptyRow()])}
          >
            + Add line
          </Button>
          {items.length > 0 && (
            <select
              aria-label="Add a product or service"
              value=""
              disabled={rows.length >= 100}
              onChange={(e) => {
                const item = items.find((i) => i.id === e.target.value);
                if (!item) return;
                const row: Row = {
                  key: nextKey++,
                  itemId: item.id,
                  description: item.unit ? `${item.name} (per ${item.unit})` : item.name,
                  quantity: "1",
                  unitPrice: item.unitPrice,
                  taxRate: item.taxRate === "0" ? "" : item.taxRate,
                };
                // fill the first empty row, otherwise add one
                setRows((rs) => {
                  const empty = rs.findIndex((r) => !r.description.trim() && !r.unitPrice.trim());
                  return empty >= 0 ? rs.map((r, i) => (i === empty ? row : r)) : [...rs, row];
                });
              }}
              className={`${selectClass} h-8 w-auto text-sm`}
            >
              <option value="">+ Add from products & services…</option>
              {items.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} · {formatMoney(i.unitPrice, currency)}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      <dl className="ml-auto grid w-64 grid-cols-2 gap-1 text-sm tabular-nums">
        <dt className="text-muted-foreground">Subtotal</dt>
        <dd className="text-right">{formatMoney(cents(totals.subtotal), currency)}</dd>
        <dt className="text-muted-foreground">Tax</dt>
        <dd className="text-right">{formatMoney(cents(totals.tax), currency)}</dd>
        <dt className="font-semibold">Total</dt>
        <dd className="text-right font-semibold">{formatMoney(cents(totals.total), currency)}</dd>
      </dl>

      <div className="grid gap-2">
        <Label htmlFor="notes">Notes for the client (optional)</Label>
        <textarea
          id="notes"
          name="notes"
          rows={3}
          maxLength={1000}
          defaultValue={invoice?.notes ?? defaultNotes ?? ""}
          placeholder="e.g. bank details, thank-you note"
          className="rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs"
        />
      </div>

      <Button type="submit" disabled={pending} className="w-fit">
        {pending ? "Saving…" : invoice ? "Save draft" : "Save as draft"}
      </Button>
    </form>
  );
}
