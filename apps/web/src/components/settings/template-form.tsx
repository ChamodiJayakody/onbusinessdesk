"use client";

import type { InvoiceTemplate, TemplateKind } from "@obd/domain";
import Link from "next/link";
import { useState } from "react";
import { saveTemplateAction } from "@/app/dashboard/settings/actions";
import { ColourField } from "@/components/setup/setup-wizard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fieldClass } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { TemplatePreview } from "./template-preview";

/** Make or change an invoice template, with a live preview beside the fields. */
export function TemplateForm({
  template,
  business,
  logoUrl,
  businessColour,
}: {
  /** The template being edited, or the one a new template starts from. */
  template: InvoiceTemplate & { editing: boolean };
  business: string;
  logoUrl: string | null;
  businessColour: string;
}) {
  const [kind, setKind] = useState<TemplateKind>(template.kind);
  const [title, setTitle] = useState(template.title);
  const [useOwnColour, setUseOwnColour] = useState(Boolean(template.accentColor));
  const [accent, setAccent] = useState(template.accentColor ?? businessColour);
  const [showLogo, setShowLogo] = useState(template.showLogo);
  const [words, setWords] = useState(template.showAmountInWords);
  const [footer, setFooter] = useState(template.footer ?? "");
  const tax = kind === "lk_vat";
  const colourOk = /^#[0-9a-fA-F]{6}$/.test(accent);

  return (
    <form action={saveTemplateAction} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      {template.editing && <input type="hidden" name="id" value={template.key} />}
      <input type="hidden" name="accentColor" value={useOwnColour && colourOk ? accent : ""} />
      <div className="grid content-start gap-5">
        <div className="grid gap-2">
          <Label htmlFor="name">Template name</Label>
          <Input
            id="name"
            name="name"
            defaultValue={template.editing ? template.name : `${template.name} (copy)`}
            required
            minLength={2}
            maxLength={60}
          />
        </div>

        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Based on</legend>
          {(
            [
              ["standard", "Standard invoice", "Any business. You choose the heading."],
              [
                "lk_vat",
                "Sri Lanka tax invoice (VAT)",
                "For VAT registered businesses: TAX INVOICE heading, both TINs, date of supply, VAT amounts, IRD serial number, total in words.",
              ],
            ] as const
          ).map(([k, label, hint]) => (
            <label
              key={k}
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-md border p-3",
                kind === k && "border-primary bg-secondary",
              )}
            >
              <input
                type="radio"
                name="kind"
                value={k}
                checked={kind === k}
                onChange={() => setKind(k)}
                className="mt-1 accent-primary"
              />
              <span className="grid">
                <span className="font-semibold">{label}</span>
                <span className="text-sm text-muted-foreground">{hint}</span>
              </span>
            </label>
          ))}
        </fieldset>

        <div className="grid gap-2">
          <Label htmlFor="title">Heading</Label>
          {tax ? (
            <p className="rounded-md border bg-muted px-3 py-2 text-sm">
              TAX INVOICE <span className="text-muted-foreground">(required by the IRD)</span>
            </p>
          ) : (
            <Input
              id="title"
              name="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={40}
              placeholder="Invoice"
            />
          )}
          {tax && <input type="hidden" name="title" value={title} />}
        </div>

        <div className="grid gap-3">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={useOwnColour}
              onChange={(e) => setUseOwnColour(e.target.checked)}
              className="size-4 accent-primary"
            />
            Use its own colour (otherwise your business colour)
          </label>
          {useOwnColour && (
            <div className="max-w-sm">
              <ColourField
                id="accent"
                label="Colour"
                hint="The heading and the line above the items."
                value={accent}
                onChange={setAccent}
              />
            </div>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="showLogo"
              checked={showLogo}
              onChange={(e) => setShowLogo(e.target.checked)}
              className="size-4 accent-primary"
            />
            Show the business logo
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="showAmountInWords"
              checked={tax || words}
              disabled={tax}
              onChange={(e) => setWords(e.target.checked)}
              className="size-4 accent-primary"
            />
            Write the total in words{tax ? " (always on tax invoices)" : ""}
          </label>
          {tax && <input type="hidden" name="showAmountInWords" value="on" />}
        </div>

        <div className="grid gap-2">
          <Label htmlFor="defaultNotes">Default notes (optional)</Label>
          <textarea
            id="defaultNotes"
            name="defaultNotes"
            rows={3}
            maxLength={1000}
            defaultValue={template.defaultNotes ?? ""}
            placeholder="e.g. bank details, payment terms. New invoices start with this."
            className={cn(fieldClass, "py-2")}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="footer">Footer (optional)</Label>
          <Input
            id="footer"
            name="footer"
            value={footer}
            onChange={(e) => setFooter(e.target.value)}
            maxLength={300}
            placeholder="e.g. Thank you for your business"
          />
        </div>

        <div className="flex gap-2 border-t pt-4">
          <Button type="submit">Save template</Button>
          <Button asChild variant="outline">
            <Link href="/dashboard/settings?tab=templates">Cancel</Link>
          </Button>
        </div>
      </div>

      <aside className="grid content-start gap-2">
        <p className="text-sm font-semibold text-muted-foreground">Preview</p>
        <TemplatePreview
          business={business}
          logoUrl={logoUrl}
          kind={kind}
          title={title}
          accent={useOwnColour && colourOk ? accent : null}
          showLogo={showLogo}
          showAmountInWords={words}
          footer={footer || null}
        />
      </aside>
    </form>
  );
}
