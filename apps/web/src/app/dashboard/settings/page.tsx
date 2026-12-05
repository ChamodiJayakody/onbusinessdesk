import { getBillingOverview, getStorageUsage } from "@obd/application";
import Link from "next/link";
import { BillingView } from "@/components/billing/billing-view";
import { DEPARTMENTS, formatBytes } from "@obd/domain";
import { PageHeader } from "@/components/page-header";
import { SectionTabs, type SectionTab } from "@/components/section/section-tabs";
import { BrandForm } from "@/components/settings/brand-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { logoUrl } from "@/lib/logo-url";
import { roleLabel } from "@/lib/roles";
import { cn } from "@/lib/utils";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { renameOrganizationAction, updateDepartmentsAction } from "./actions";

const TABS = ["business", "brand", "departments", "categories", "billing", "storage"] as const;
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
  const wanted: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : "business";
  const tab: Tab =
    (wanted === "categories" && !canCategories) || (wanted === "billing" && !canBilling)
      ? "business"
      : wanted;
  const billing = tab === "billing" ? await getBillingOverview(getDb(), actor, org.id) : null;
  const storage =
    tab === "storage" && canSeeStorage ? await getStorageUsage(getDb(), actor, org.id) : null;
  const storagePct = storage ? Math.min(100, (storage.usedBytes / storage.limitBytes) * 100) : 0;
  const href = (t: Tab) =>
    t === "business" ? "/dashboard/settings" : `/dashboard/settings?tab=${t}`;
  const tabs: SectionTab[] = [
    { key: "business", label: "Business", href: href("business") },
    { key: "brand", label: "Logo and colours", href: href("brand") },
    { key: "departments", label: "Departments", href: href("departments") },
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
              Your access: {roleLabel(access.roleKey)}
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
            <CardTitle>Departments</CardTitle>
            <CardDescription>
              Switch departments on as your business grows. Switching one off only hides its pages;
              nothing is deleted.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {notice}
            <form action={updateDepartmentsAction} className="grid gap-3">
              <ul className="grid gap-2">
                {DEPARTMENTS.map((d) => {
                  const on = org.departments.includes(d.key);
                  return (
                    <li key={d.key}>
                      <label
                        className={cn(
                          "flex items-start gap-3 rounded-md border p-3",
                          d.required || !canEdit
                            ? "bg-muted"
                            : "cursor-pointer hover:border-primary",
                        )}
                      >
                        <input
                          type="checkbox"
                          name="departments"
                          value={d.key}
                          defaultChecked={on}
                          disabled={d.required || !canEdit}
                          className="mt-1 size-4 accent-primary"
                        />
                        {d.required && <input type="hidden" name="departments" value={d.key} />}
                        <span className="grid">
                          <span className="font-bold">{d.title}</span>
                          <span className="text-sm text-muted-foreground">{d.description}</span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              <p className="text-xs text-muted-foreground">
                More departments (Sales, Marketing, HR and others) are coming.
              </p>
              {canEdit ? (
                <Button type="submit" className="w-fit">
                  Save departments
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
