import { listStatements } from "@obd/application";
import { Landmark, Upload } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormError } from "@/components/form-error";
import { SectionTabs } from "@/components/section/section-tabs";
import { PageHeader } from "@/components/page-header";
import { Notice } from "@/components/time/time-bits";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { deleteStatementAction, uploadStatementAction } from "./actions";

const shortDate = (iso: string | null) =>
  iso
    ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
    : "—";

/** Bank statements: upload a CSV, then match its lines to what's in the app. */
export default async function BankPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; error?: string; message?: string }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  if (!access.permissions["finance.payment.read"]) notFound();
  const canImport = Boolean(access.permissions["finance.payment.post"]);
  const sp = await searchParams;
  const { imports, accounts } = await listStatements(getDb(), actor, org.id);
  const importing = canImport && sp.tab === "import";

  return (
    <div className="grid w-full max-w-5xl gap-4">
      <PageHeader eyebrow="Finance & Accounting" title="Bank statements" />
      {canImport && (
        <SectionTabs
          active={importing ? "import" : "list"}
          tabs={[
            {
              key: "list",
              label: "Statements",
              href: "/dashboard/finance/bank",
              count: imports.length,
            },
            {
              key: "import",
              label: "Import a statement",
              href: "/dashboard/finance/bank?tab=import",
              create: true,
            },
          ]}
        />
      )}
      <FormError message={sp.error} />
      <Notice message={sp.message} />

      {importing && (
        <Card>
          <CardHeader>
            <CardTitle>Import a statement</CardTitle>
            <CardDescription>
              Download your statement as a CSV file from online banking (Commercial Bank, Sampath,
              HNB, BOC, NDB and most others offer CSV next to PDF). The app reads the lines and
              suggests which payment, income or expense each one is.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              action={uploadStatementAction}
              className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
            >
              <div className="grid gap-1.5">
                <Label htmlFor="accountName">Account</Label>
                <Input
                  id="accountName"
                  name="accountName"
                  list="bank-accounts"
                  required
                  minLength={2}
                  maxLength={80}
                  defaultValue={accounts[0] ?? ""}
                  placeholder="e.g. Commercial Bank current"
                />
                <datalist id="bank-accounts">
                  {accounts.map((a) => (
                    <option key={a} value={a} />
                  ))}
                </datalist>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="file">CSV file</Label>
                <Input
                  id="file"
                  name="file"
                  type="file"
                  accept=".csv,.txt,text/csv"
                  required
                  className="pt-1.5"
                />
              </div>
              <Button type="submit">
                <Upload className="size-4" aria-hidden /> Upload
              </Button>
            </form>
            <p className="mt-3 text-xs text-muted-foreground">
              Lines already imported from an earlier statement are skipped, so overlapping periods
              are fine. Up to 2 MB per file.
            </p>
          </CardContent>
        </Card>
      )}

      {!importing &&
        (imports.length === 0 ? (
          <div className="grid justify-items-center gap-2 rounded-lg border border-dashed bg-card p-10 text-center">
            <Landmark className="size-8 text-muted-foreground" aria-hidden />
            <p className="font-semibold">No statements yet</p>
            <p className="max-w-md text-sm text-muted-foreground">
              Import one to check that every payment and expense in the bank is also in the app.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border bg-card">
            <table className="w-full text-sm">
              <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Account</th>
                  <th className="px-4 py-2.5 font-semibold">Period</th>
                  <th className="px-4 py-2.5 font-semibold">Lines</th>
                  <th className="px-4 py-2.5 font-semibold">Still to do</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {imports.map((i) => (
                  <tr key={i.id} className="hover:bg-muted/40">
                    <td className="px-4 py-2.5">
                      <Link
                        href={`/dashboard/finance/bank/${i.id}`}
                        className="font-semibold hover:underline"
                      >
                        {i.accountName}
                      </Link>
                      <span className="block text-xs text-muted-foreground">{i.fileName}</span>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">
                      {i.status === "mapping"
                        ? "Waiting for the column check"
                        : `${shortDate(i.firstDate)} – ${shortDate(i.lastDate)}`}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      {i.status === "mapping" ? "—" : i.lineCount}
                      {i.skippedCount > 0 && (
                        <span className="text-xs text-muted-foreground">
                          {" "}
                          (+{i.skippedCount} skipped)
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      {i.status === "mapping" ? (
                        <Link
                          href={`/dashboard/finance/bank/${i.id}`}
                          className="font-semibold text-primary hover:underline"
                        >
                          Check columns
                        </Link>
                      ) : i.todo > 0 ? (
                        <span className="rounded-full bg-[#fff3d6] px-2 py-0.5 text-xs font-semibold text-[#8a4b05]">
                          {i.todo} to do
                        </span>
                      ) : (
                        <span className="rounded-full bg-[#e2f5ea] px-2 py-0.5 text-xs font-semibold text-[#13703f]">
                          All done
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {canImport && (
                        <form action={deleteStatementAction}>
                          <input type="hidden" name="id" value={i.id} />
                          <Button type="submit" size="sm" variant="ghost">
                            Remove
                          </Button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
    </div>
  );
}
