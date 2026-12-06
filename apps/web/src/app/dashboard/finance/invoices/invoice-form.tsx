"use client";

import type { Contact, InvoiceDetail, Item, ProjectSummary } from "@obd/application";
import type { InvoiceTemplate } from "@obd/domain";
import Link from "next/link";
import { useState } from "react";
import { LinesForm } from "@/components/finance/lines-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectClass } from "@/lib/labels";
import { saveInvoiceAction } from "./actions";

/** The invoice draft form: its template and date of supply, then the shared lines form. */
export function InvoiceForm({
  invoice,
  defaultDueDate,
  templates,
  defaultTemplate,
  vatReady,
  ...rest
}: {
  invoice?: InvoiceDetail;
  contacts: Contact[];
  projects: ProjectSummary[];
  projectRequired: boolean;
  currency: string;
  defaultDueDate: string;
  items?: Item[];
  templates: InvoiceTemplate[];
  defaultTemplate: string;
  /** The business is VAT registered with its TIN and address (needed to issue tax invoices). */
  vatReady: boolean;
}) {
  const [template, setTemplate] = useState(invoice?.templateKey ?? defaultTemplate);
  const chosen = templates.find((t) => t.key === template);
  const tax = chosen?.kind === "lk_vat";

  const top = (
    <div className="grid gap-4 rounded-md border bg-muted/40 p-3 sm:grid-cols-3">
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor="template">Template</Label>
        <select
          id="template"
          name="template"
          value={template}
          onChange={(e) => setTemplate(e.target.value)}
          className={selectClass}
        >
          {templates.map((t) => (
            <option key={t.key} value={t.key}>
              {t.name}
              {t.key === defaultTemplate ? " (default)" : ""}
            </option>
          ))}
        </select>
        {tax && !vatReady && (
          <p className="text-xs text-destructive">
            Tax invoices need your business to be VAT registered, with its TIN and address.{" "}
            <Link href="/dashboard/settings?tab=tax" className="font-semibold underline">
              Set them up in Settings → Tax
            </Link>{" "}
            before issuing.
          </p>
        )}
        {tax && vatReady && (
          <p className="text-xs text-muted-foreground">
            Prints as a TAX INVOICE with both TINs, both dates, the VAT amounts and an IRD serial
            number. Add the client&apos;s TIN and address on their contact.
          </p>
        )}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="supplyDate">Date of supply{tax ? "" : " (optional)"}</Label>
        <Input
          id="supplyDate"
          name="supplyDate"
          type="date"
          defaultValue={invoice?.supplyDate ?? ""}
        />
        <p className="text-xs text-muted-foreground">Leave empty to use the invoice date.</p>
      </div>
    </div>
  );

  return (
    <LinesForm
      kind="invoice"
      save={saveInvoiceAction}
      defaultDate={defaultDueDate}
      top={top}
      defaultNotes={templates.find((t) => t.key === defaultTemplate)?.defaultNotes}
      record={
        invoice && {
          id: invoice.id,
          contactId: invoice.contactId,
          projectId: invoice.projectId,
          date: invoice.dueDate,
          notes: invoice.notes,
          lines: invoice.lines,
        }
      }
      {...rest}
    />
  );
}
