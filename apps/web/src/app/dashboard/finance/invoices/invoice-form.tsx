"use client";

import type { Contact, InvoiceDetail, Item, ProjectSummary } from "@obd/application";
import { LinesForm } from "@/components/finance/lines-form";
import { saveInvoiceAction } from "./actions";

/** The invoice draft form (the shared lines form, saving as an invoice). */
export function InvoiceForm({
  invoice,
  defaultDueDate,
  ...rest
}: {
  invoice?: InvoiceDetail;
  contacts: Contact[];
  projects: ProjectSummary[];
  projectRequired: boolean;
  currency: string;
  defaultDueDate: string;
  items?: Item[];
}) {
  return (
    <LinesForm
      kind="invoice"
      save={saveInvoiceAction}
      defaultDate={defaultDueDate}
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
