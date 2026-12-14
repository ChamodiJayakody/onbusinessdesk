import {
  listDepartments,
  getBillingOverview,
  getStorageUsage,
  getTaxSettings,
  getTimeBilling,
  listInvoiceTemplates,
} from "@obd/application";
import { TemplatePreview } from "@/components/settings/template-preview";
import Link from "next/link";
import { BillingView } from "@/components/billing/billing-view";
import { formatBytes, OFFERING_CHOICES } from "@obd/domain";
import { PageHeader } from "@/components/page-header";
import { SectionTabs, type SectionTab } from "@/components/section/section-tabs";
import { BrandForm } from "@/components/settings/brand-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { logoUrl } from "@/lib/logo-url";
import { selectClass } from "@/lib/labels";
import { roleLabel } from "@/lib/roles";
import { cn } from "@/lib/utils";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import {
  deleteTemplateAction,
  renameOrganizationAction,
  setDefaultTemplateAction,
  updateDepartmentAction,
  updateOfferingAction,
  updateTaxAction,
  updateTimeBillingAction,
} from "./actions";

const TABS = [
  "business",
  "brand",
  "departments",
  "tax",
  "time",
  "templates",
  "categories",
  "billing",
  "storage",
] as const;
type Tab = (typeof TABS)[number];

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string; tab?: string }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  const sp = await searchParams;
  const canEdit = Boolean(access.permissions["org.settings.update"]);
  const canSeeStorage = Boolean(access.permissions["file.quota.read"]);
  const canCategories = Boolean(access.permissions["finance.category.manage"]);
  const canBilling = Boolean(access.permissions["billing.plan.read"]);
  const canInvoices = Boolean(access.permissions["finance.invoice.read"]);
  const wanted: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : "business";
  const tab: Tab =
    (wanted === "categories" && !canCategories) ||
    (wanted === "billing" && !canBilling) ||
    (wanted === "templates" && !canInvoices)
      ? "business"
      : wanted;
  const db = getDb();
  const [billing, tax, templates, timeBilling, depts] = await Promise.all([
    tab === "billing" ? getBillingOverview(db, actor, org.id) : null,
    tab === "tax" ? getTaxSettings(db, actor, org.id) : null,
    tab === "templates" ? listInvoiceTemplates(db, actor, org.id) : null,
    tab === "time" ? getTimeBilling(db, actor, org.id) : null,
    tab === "departments" ? listDepartments(db, actor, org.id) : null,
  ]);
  const storage =
    tab === "storage" && canSeeStorage ? await getStorageUsage(getDb(), actor, org.id) : null;
  const storagePct = storage ? Math.min(100, (storage.usedBytes / storage.limitBytes) * 100) : 0;
  const href = (t: Tab) =>
    t === "business" ? "/dashboard/settings" : `/dashboard/settings?tab=${t}`;
  const tabs: SectionTab[] = [
    { key: "business", label: "Business", href: href("business") },
    { key: "brand", label: "Logo and colours", href: href("brand") },
    { key: "departments", label: "Departments", href: href("departments") },
    { key: "tax", label: "Tax", href: href("tax") },
    { key: "time", label: "Time tracking", href: href("time") },
    ...(canInvoices
      ? [{ key: "templates", label: "Invoice templates", href: href("templates") }]
      : []),
    ...(canCategories
      ? [{ key: "categories", label: "Finance categories", href: href("categories") }]
      : []),
    ...(canBilling ? [{ key: "billing", label: "Plan and billing", href: href("billing") }] : []),
    ...(canSeeStorage ? [{ key: "storage", label: "Storage", href: href("storage") }] : []),
  ];
  const notice = (
    <>
      {sp.error && <p className="text-sm text-destructive">{sp.error}</p>}
      {sp.message && (
        <p role="status" className="text-sm font-semibold text-[#13703f]">
          {sp.message}
        </p>
      )}
    </>
  );
  const readOnly = (
    <p className="text-sm text-muted-foreground">Only Owners and Admins can change this.</p>
  );

  return (
    <div className="grid w-full gap-4">
      <PageHeader eyebrow="IT & Administration" title="Settings" />
      <SectionTabs tabs={tabs} active={tab} />

      {tab === "business" && (
        <div className="grid max-w-3xl gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Business details</CardTitle>
            </CardHeader>
            <CardContent>
              {canEdit ? (
                <form action={renameOrganizationAction} className="grid gap-4">
                  <div className="grid gap-2">
                    <Label htmlFor="name">Business name</Label>
                    <Input
                      id="name"
                      name="name"
                      defaultValue={org.name}
                      required
                      minLength={2}
                      maxLength={100}
                    />
                  </div>
                  {notice}
                  <Button type="submit" className="w-fit">
                    Save
                  </Button>
                </form>
              ) : (
                <p className="text-sm">{org.name}</p>
              )}
            </CardContent>
          </Card>
          <details className="rounded-lg border bg-card p-4">
            <summary className="cursor-pointer text-sm font-semibold">
              Your access: {roleLabel(access.roleKey, access.customRole?.name)}
            </summary>
            <ul className="mt-3 grid gap-1 font-mono text-xs">
              {Object.entries(access.permissions).map(([key, scope]) => (
                <li key={key}>
                  {key} <span className="text-muted-foreground">({String(scope)})</span>
                </li>
              ))}
            </ul>
          </details>
        </div>
      )}

      {tab === "brand" && (
        <Card className="max-w-3xl">
          <CardHeader>
            <CardTitle>Logo and colours</CardTitle>
            <CardDescription>Used across the app for everyone in this business.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {notice}
            {canEdit ? (
              <BrandForm
                logoUrl={logoUrl(org.id, org.logoVersion)}
                primary={org.primaryColor}
                secondary={org.secondaryColor}
              />
            ) : (
              readOnly
            )}
          </CardContent>
        </Card>
      )}

      {tab === "departments" && (
        <Card className="max-w-3xl">
          <CardHeader>
            <CardTitle>What you sell</CardTitle>
            <CardDescription>
              The menus and Home follow this: a products business sees the sales counter first and
              no projects or timesheets; a services business the reverse.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form action={updateOfferingAction} className="grid gap-3">
              <div className="grid gap-2 sm:grid-cols-3">
                {OFFERING_CHOICES.map((o) => (
                  <label
                    key={o.value}
                    className="grid cursor-pointer gap-1 rounded-xl border p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-secondary has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50"
                  >
                    <input
                      type="radio"
                      name="offering"
                      value={o.value}
                      defaultChecked={org.offering === o.value}
                      className="sr-only"
                    />
                    <span className="font-semibold">{o.label}</span>
                    <span className="text-xs text-muted-foreground">{o.hint}</span>
                  </label>
                ))}
              </div>
              <Button type="submit" className="w-fit" disabled={!canEdit}>
                Save
              </Button>
            </form>
          </CardContent>
        </Card>
      )}
      {tab === "departments" && (
        <Card className="max-w-3xl">
          <CardHeader>
            <CardTitle>Departments</CardTitle>
            <CardDescription>
              Name each department the way your business does, give it a manager, and switch it on
              as you grow.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {notice}
            <ul className="grid gap-3">
              {depts?.departments.map((d) => (
                <li key={d.key}>
                  <form
                    action={updateDepartmentAction}
                    className={cn("grid gap-3 rounded-xl border p-4", !d.active && "bg-muted/60")}
                  >
                    <input type="hidden" name="key" value={d.key} />
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <span className="grid">
                        <span className="font-bold">{d.name}</span>
                        <span className="text-sm text-muted-foreground">
                          {d.description}
                          {d.name !== d.defaultName ? ` (${d.defaultName})` : ""}
                        </span>
                      </span>
                      <label className="flex items-center gap-2 text-sm font-semibold">
                        <input
                          type="checkbox"
                          name="active"
                          defaultChecked={d.active}
                          disabled={d.required || !canEdit}
                          className="size-4 accent-primary"
                        />
                        {d.required && <input type="hidden" name="active" value="on" />}
                        {d.required ? "Always on" : "On"}
                      </label>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="grid gap-1.5">
                        <Label htmlFor={`dept-name-${d.key}`}>Name</Label>
                        <Input
                          id={`dept-name-${d.key}`}
                          name="name"
                          defaultValue={d.name}
                          placeholder={d.defaultName}
                          maxLength={60}
                          disabled={!canEdit}
                        />
                      </div>
                      <div className="grid gap-1.5">
                        <Label htmlFor={`dept-manager-${d.key}`}>Manager</Label>
                        <select
                          id={`dept-manager-${d.key}`}
                          name="managerUserId"
                          defaultValue={d.manager?.userId ?? ""}
                          disabled={!canEdit}
                          className={selectClass}
                        >
                          <option value="">No manager</option>
                          {depts.people.map((p) => (
                            <option key={p.userId} value={p.userId}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    {canEdit && (
                      <Button type="submit" variant="outline" size="sm" className="w-fit">
                        Save {d.name}
                      </Button>
                    )}
                  </form>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              Switching a department off only hides its pages; nothing is deleted. More departments
              (Sales &amp; CRM, People &amp; HR and others) appear here as they are added.
            </p>
            {!canEdit && readOnly}
          </CardContent>
        </Card>
      )}

      {tab === "tax" && tax && (
        <Card className="max-w-3xl">
          <CardHeader>
            <CardTitle>Tax</CardTitle>
            <CardDescription>
              For Sri Lankan VAT. These details print on tax invoices (the IRD format, required from
              1 October 2026). Invoices already issued keep what they printed.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {notice}
            <form action={updateTaxAction} className="grid gap-4">
              <label className="flex items-start gap-3 rounded-md border p-3">
                <input
                  type="checkbox"
                  name="vatRegistered"
                  defaultChecked={tax.vatRegistered}
                  disabled={!canEdit}
                  className="mt-1 size-4 accent-primary"
                />
                <span className="grid">
                  <span className="font-semibold">This business is VAT registered</span>
                  <span className="text-sm text-muted-foreground">
                    Lets you issue invoices with the Sri Lanka tax invoice template.
                  </span>
                </span>
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-2">
                  <Label htmlFor="tin">TIN</Label>
                  <Input
                    id="tin"
                    name="tin"
                    inputMode="numeric"
                    placeholder="9 digits"
                    defaultValue={tax.tin ?? ""}
                    maxLength={11}
                    disabled={!canEdit}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="phone">Phone (optional)</Label>
                  <Input
                    id="phone"
                    name="phone"
                    defaultValue={tax.phone ?? ""}
                    maxLength={40}
                    disabled={!canEdit}
                  />
                </div>
                <div className="grid gap-2 sm:col-span-2">
                  <Label htmlFor="address">Registered address</Label>
                  <Input
                    id="address"
                    name="address"
                    defaultValue={tax.address ?? ""}
                    maxLength={300}
                    disabled={!canEdit}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="invoiceSeriesCode">Invoice series code</Label>
                  <Input
                    id="invoiceSeriesCode"
                    name="invoiceSeriesCode"
                    defaultValue={tax.invoiceSeriesCode}
                    maxLength={15}
                    className="font-mono uppercase"
                    disabled={!canEdit}
                  />
                  <p className="text-xs text-muted-foreground">
                    The middle part of tax invoice numbers (YYMMM_<b>CODE</b>_00001), for example
                    MAIN or a branch code. 1 to 15 letters or digits.
                  </p>
                </div>
              </div>
              {canEdit ? (
                <Button type="submit" className="w-fit">
                  Save tax details
                </Button>
              ) : (
                readOnly
              )}
            </form>
          </CardContent>
        </Card>
      )}

      {tab === "templates" && templates && (
        <div className="grid gap-4">
          {notice}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="max-w-2xl text-sm text-muted-foreground">
              Every invoice is drawn with a template. New invoices start with the default; you can
              pick another on each invoice. Issued invoices keep the look they were issued with.
            </p>
            {templates.canManage && (
              <Button asChild size="sm">
                <Link href="/dashboard/settings/templates/new">New template</Link>
              </Button>
            )}
          </div>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {templates.templates.map((t) => {
              const isDefault = t.key === templates.defaultKey;
              return (
                <li
                  key={t.key}
                  className={cn(
                    "grid content-start gap-3 rounded-lg border bg-card p-3",
                    isDefault && "border-primary ring-1 ring-primary",
                  )}
                >
                  <TemplatePreview
                    business={org.name}
                    logoUrl={logoUrl(org.id, org.logoVersion)}
                    kind={t.kind}
                    title={t.title}
                    accent={t.accentColor}
                    showLogo={t.showLogo}
                    showAmountInWords={t.showAmountInWords}
                    footer={t.footer}
                  />
                  <div className="grid gap-0.5">
                    <p className="font-bold">{t.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {t.builtIn ? "Built in" : "Your template"}
                      {t.kind === "lk_vat" ? " · Sri Lanka VAT" : ""}
                      {isDefault ? " · Default" : ""}
                    </p>
                  </div>
                  {templates.canManage && (
                    <div className="flex flex-wrap gap-1.5">
                      {!isDefault && (
                        <form action={setDefaultTemplateAction}>
                          <input type="hidden" name="key" value={t.key} />
                          <Button size="sm" variant="outline">
                            Make default
                          </Button>
                        </form>
                      )}
                      {t.builtIn ? (
                        <Button asChild size="sm" variant="ghost">
                          <Link href={`/dashboard/settings/templates/new?from=${t.key}`}>Copy</Link>
                        </Button>
                      ) : (
                        <>
                          <Button asChild size="sm" variant="ghost">
                            <Link href={`/dashboard/settings/templates/${t.key}`}>Edit</Link>
                          </Button>
                          <Button asChild size="sm" variant="ghost">
                            <Link href={`/dashboard/settings/templates/new?from=${t.key}`}>
                              Copy
                            </Link>
                          </Button>
                          <form action={deleteTemplateAction}>
                            <input type="hidden" name="id" value={t.key} />
                            <Button size="sm" variant="ghost">
                              Delete
                            </Button>
                          </form>
                        </>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {tab === "time" && timeBilling && (
        <Card className="max-w-3xl">
          <CardHeader>
            <CardTitle>Time tracking</CardTitle>
            <CardDescription>
              Everyone can track time on tasks. This decides whether that time can also be charged
              to clients. Each project can choose differently in its Time tab.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {notice}
            <form action={updateTimeBillingAction} className="grid gap-3">
              <p className="text-sm font-semibold">How do you usually charge clients?</p>
              {(
                [
                  [
                    "fixed",
                    "A fixed price per job (or not by time)",
                    "Time is tracked to see where it goes and compare with estimates. No hourly rates, no billable time.",
                  ],
                  [
                    "hourly",
                    "By the hour",
                    "Time can be billable. Set hourly rates on projects and turn unbilled hours into invoices.",
                  ],
                ] as const
              ).map(([value, label, hint]) => (
                <label
                  key={value}
                  className="flex cursor-pointer items-start gap-3 rounded-md border p-3 has-[:checked]:border-primary has-[:checked]:bg-secondary"
                >
                  <input
                    type="radio"
                    name="timeBilling"
                    value={value}
                    defaultChecked={timeBilling.timeBilling === value}
                    disabled={!canEdit}
                    className="mt-1 accent-primary"
                  />
                  <span className="grid">
                    <span className="font-semibold">{label}</span>
                    <span className="text-sm text-muted-foreground">{hint}</span>
                  </span>
                </label>
              ))}
              <p className="text-xs text-muted-foreground">
                Staff salaries aren&apos;t affected: hourly rates here are what clients pay, not
                what people earn. Switching never deletes rates or billed time; they are only
                hidden.
              </p>
              {canEdit ? (
                <Button type="submit" className="w-fit">
                  Save
                </Button>
              ) : (
                readOnly
              )}
            </form>
          </CardContent>
        </Card>
      )}

      {tab === "categories" && (
        <Card className="max-w-3xl">
          <CardHeader>
            <CardTitle>Finance categories</CardTitle>
            <CardDescription>
              Every income and expense gets a category (for example Rent, Salaries, Sales), so the
              Finance overview can show where money comes from and where it goes. A starter set is
              created with each business; most businesses only rename or add a few.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline">
              <Link href="/dashboard/finance/categories">Manage categories</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {tab === "billing" && billing && <BillingView billing={billing} embedded />}

      {tab === "storage" && storage && (
        <Card className="max-w-3xl">
          <CardHeader>
            <CardTitle>File storage</CardTitle>
            <CardDescription>
              {formatBytes(storage.usedBytes)} of {formatBytes(storage.limitBytes)} used by this
              business&apos;s files.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div
              role="progressbar"
              aria-label="File storage used"
              aria-valuenow={Math.round(storagePct)}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-2.5 rounded-full bg-muted"
            >
              <div
                className={`h-2.5 rounded-full ${storagePct > 90 ? "bg-destructive" : "bg-primary"}`}
                style={{ width: `${Math.max(storagePct, storage.usedBytes ? 1 : 0)}%` }}
              />
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
