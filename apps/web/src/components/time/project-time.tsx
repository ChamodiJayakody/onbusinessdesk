import type { InvoiceTemplate } from "@obd/domain";
import type { ProjectTime } from "@obd/application";
import { addDays, formatEstimate } from "@obd/domain";
import Link from "next/link";
import {
  billTimeAction,
  setBillingMethodAction,
  setRatesAction,
} from "@/app/dashboard/time/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectClass } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { SpentBar, TimeEntryList } from "./time-bits";

const money = (currency: string, v: string) =>
  `${currency} ${Number(v).toLocaleString("en-LK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** A project's Time tab: hours against estimates, by person and task, rates, and billing. */
export function ProjectTimeTab({
  projectId,
  time,
  today,
  templates,
  defaultTemplate,
}: {
  projectId: string;
  time: ProjectTime;
  today: string;
  templates: InvoiceTemplate[];
  defaultTemplate: string;
}) {
  const back = `/dashboard/projects/${projectId}?tab=time`;
  const vatDefault = templates.find((t) => t.key === defaultTemplate)?.kind === "lk_vat";
  return (
    <div className="grid gap-4">
      {!time.canSeeAll && (
        <p className="text-sm text-muted-foreground">You see the time you logged yourself.</p>
      )}
      <div className="grid gap-4 md:grid-cols-3">
        <Card className={time.canBill ? "md:col-span-2" : "md:col-span-3"}>
          <CardContent className="grid gap-4 pt-6">
            <SpentBar spent={time.totalMinutes} estimate={time.estimateMinutes || null} />
            {time.hourly && (
              <div className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">Billable</p>
                  <p className="font-bold tabular-nums">{formatEstimate(time.billableMinutes)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Not billed yet</p>
                  <p className="font-bold tabular-nums">{formatEstimate(time.unbilledMinutes)}</p>
                </div>
                {time.unbilledValue !== null && (
                  <div>
                    <p className="text-xs text-muted-foreground">Worth</p>
                    <p className="font-bold tabular-nums">
                      {money(time.currency, time.unbilledValue)}
                    </p>
                  </div>
                )}
                {time.rate !== null && (
                  <div>
                    <p className="text-xs text-muted-foreground">Project rate</p>
                    <p className="font-bold tabular-nums">{money(time.currency, time.rate)} / h</p>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {time.canBill && (
          <Card>
            <CardHeader>
              <CardTitle>Bill the time</CardTitle>
              <CardDescription>
                Makes a draft invoice for the client: one line per task, hours × rate.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {!time.hasClient ? (
                <p className="text-sm text-muted-foreground">
                  Choose a client for this project first (Settings tab).
                </p>
              ) : time.unbilledMinutes === 0 ? (
                <p className="text-sm text-muted-foreground">No unbilled time right now.</p>
              ) : time.unratedMinutes > 0 ? (
                <p className="text-sm text-muted-foreground">
                  {formatEstimate(time.unratedMinutes)} has no hourly rate. Set the rates below
                  first.
                </p>
              ) : (
                <form action={billTimeAction} className="grid gap-3">
                  <input type="hidden" name="projectId" value={projectId} />
                  <div className="grid gap-1.5">
                    <Label htmlFor="bill-template">Template</Label>
                    <select
                      id="bill-template"
                      name="template"
                      defaultValue={defaultTemplate}
                      className={selectClass}
                    >
                      {templates.map((t) => (
                        <option key={t.key} value={t.key}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="grid gap-1.5">
                      <Label htmlFor="bill-due">Due date</Label>
                      <Input
                        id="bill-due"
                        name="dueDate"
                        type="date"
                        defaultValue={addDays(today, 30)}
                        required
                      />
                    </div>
                    <div className="grid gap-1.5">
                      <Label htmlFor="bill-tax">Tax %</Label>
                      <Input
                        id="bill-tax"
                        name="taxRate"
                        inputMode="decimal"
                        defaultValue={vatDefault ? "18" : ""}
                        placeholder="0"
                      />
                    </div>
                  </div>
                  <Button type="submit" size="sm" className="w-fit">
                    Create draft invoice
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    The time is marked billed. Delete the draft or void the invoice to free it.
                  </p>
                </form>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>By person</CardTitle>
          </CardHeader>
          <CardContent>
            {time.byPerson.length === 0 ? (
              <p className="text-sm text-muted-foreground">No time logged yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="pb-2 font-semibold">Person</th>
                      <th className="pb-2 text-right font-semibold">Logged</th>
                      {time.hourly && <th className="pb-2 text-right font-semibold">Not billed</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {time.byPerson.map((p) => (
                      <tr key={p.person.userId}>
                        <td className="py-2">{p.person.name}</td>
                        <td className="py-2 text-right tabular-nums">
                          {formatEstimate(p.minutes)}
                        </td>
                        {time.hourly && (
                          <td className="py-2 text-right tabular-nums">
                            {formatEstimate(p.unbilledMinutes)}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>By task</CardTitle>
          </CardHeader>
          <CardContent>
            {time.byTask.length === 0 ? (
              <p className="text-sm text-muted-foreground">No time or estimates yet.</p>
            ) : (
              <ul className="grid gap-2 text-sm">
                {time.byTask.map((t) => {
                  const over = t.estimateMinutes !== null && t.minutes > t.estimateMinutes;
                  return (
                    <li
                      key={t.taskId ?? "none"}
                      className="flex items-center justify-between gap-3"
                    >
                      {t.taskId ? (
                        <Link
                          href={`/dashboard/tasks/${t.taskId}`}
                          className="truncate hover:underline"
                        >
                          {t.label}
                        </Link>
                      ) : (
                        <span className="truncate text-muted-foreground">{t.label}</span>
                      )}
                      <span className="shrink-0 tabular-nums">
                        <span className={cn(over && "font-semibold text-destructive")}>
                          {formatEstimate(t.minutes)}
                        </span>
                        {t.estimateMinutes !== null && (
                          <span className="text-muted-foreground">
                            {" "}
                            / {formatEstimate(t.estimateMinutes)}
                          </span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {time.canChangeBilling && (
        <Card>
          <CardHeader>
            <CardTitle>How this project is charged</CardTitle>
            <CardDescription>
              By the hour: time is billable and can be turned into an invoice (hours × rate). Fixed
              price: the client pays an agreed price; time is tracked only to see where it goes.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form action={setBillingMethodAction} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="projectId" value={projectId} />
              <input type="hidden" name="back" value={back} />
              <select
                name="billingMethod"
                defaultValue={time.billingMethod ?? ""}
                aria-label="How this project is charged"
                className={cn(selectClass, "w-72")}
              >
                <option value="">
                  Business setting (
                  {time.businessBilling === "hourly" ? "by the hour" : "fixed price"})
                </option>
                <option value="hourly">By the hour</option>
                <option value="fixed">Fixed price</option>
              </select>
              <Button type="submit" size="sm" variant="outline">
                Save
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {time.canSeeMoney && time.hourly && (
        <Card>
          <CardHeader>
            <CardTitle>Hourly rates</CardTitle>
            <CardDescription>
              What an hour on this project is billed at. Give someone their own rate if theirs is
              different; leave it empty to use the project rate.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form action={setRatesAction} className="grid gap-4">
              <input type="hidden" name="projectId" value={projectId} />
              <input type="hidden" name="back" value={back} />
              <div className="grid max-w-xs gap-1.5">
                <Label htmlFor="rate">Project rate ({time.currency} per hour)</Label>
                <Input
                  id="rate"
                  name="rate"
                  inputMode="decimal"
                  defaultValue={time.rate ?? ""}
                  placeholder="e.g. 4500"
                  disabled={!time.canSetRates}
                />
              </div>
              {time.memberRates.length > 0 && (
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {time.memberRates.map((m) => (
                    <div key={m.person.userId} className="grid gap-1.5">
                      <Label htmlFor={`rate-${m.person.userId}`} className="font-normal">
                        {m.person.name}
                      </Label>
                      <Input
                        id={`rate-${m.person.userId}`}
                        name={`rate:${m.person.userId}`}
                        inputMode="decimal"
                        defaultValue={m.rate ?? ""}
                        placeholder={time.rate ? `Project rate (${time.rate})` : "Project rate"}
                        disabled={!time.canSetRates}
                      />
                    </div>
                  ))}
                </div>
              )}
              {time.canSetRates && (
                <Button type="submit" size="sm" className="w-fit">
                  Save rates
                </Button>
              )}
            </form>
          </CardContent>
        </Card>
      )}

      <section className="grid gap-2">
        <h2 className="text-sm font-bold">Recent time</h2>
        <TimeEntryList
          entries={time.recent}
          back={back}
          today={today}
          showPerson={time.canSeeAll}
          showBillable={time.hourly}
        />
      </section>
    </div>
  );
}
