import { getTimesheet } from "@obd/application";
import { addDays, formatEstimate } from "@obd/domain";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { FormError } from "@/components/form-error";
import { SectionTabs } from "@/components/section/section-tabs";
import { PageHeader } from "@/components/page-header";
import { LogTimeForm, Notice, TimeEntryList, dayLabel } from "@/components/time/time-bits";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { selectClass } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

const range = (from: string, to: string) => {
  const f = (iso: string, opts: Intl.DateTimeFormatOptions) =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { ...opts, timeZone: "UTC" });
  return `${f(from, { day: "numeric", month: "short" })} – ${f(to, { day: "numeric", month: "short", year: "numeric" })}`;
};

/** A week of time: mine, or my team's for managers. */
export default async function TimesheetPage({
  searchParams,
}: {
  searchParams: Promise<{
    week?: string;
    user?: string;
    project?: string;
    tab?: string;
    error?: string;
    message?: string;
  }>;
}) {
  const { actor, org } = await requireActiveOrg();
  const sp = await searchParams;
  const sheet = await getTimesheet(getDb(), actor, org.id, {
    week: sp.week,
    userId: sp.user,
    projectId: sp.project,
  });
  const query = (week: string) => {
    const q = new URLSearchParams({ week });
    if (sp.user) q.set("user", sp.user);
    if (sp.project) q.set("project", sp.project);
    return `/dashboard/time?${q}`;
  };
  const here = query(sheet.weekStart);
  const logging = sp.tab === "log";
  const isThisWeek = sheet.days.includes(sheet.today);
  const max = Math.max(60, ...sheet.dayTotals);
  const userValue =
    sheet.userId === null ? "all" : sheet.userId === actor.userId ? "" : sheet.userId;

  return (
    <div className="grid w-full max-w-6xl gap-4">
      <PageHeader eyebrow="Operations" title="Timesheets" />
      <SectionTabs
        active={logging ? "log" : "week"}
        tabs={[
          { key: "week", label: "Week", href: here },
          { key: "log", label: "Log time", href: `${here}&tab=log`, create: true },
        ]}
      />
      <FormError message={sp.error} />
      <Notice message={sp.message} />

      {logging ? (
        <Card className="w-full max-w-xl">
          <CardHeader>
            <CardTitle>Log time</CardTitle>
          </CardHeader>
          <CardContent>
            {sheet.myTasks.length ? (
              <LogTimeForm
                back={`${here}&tab=log`}
                today={sheet.today}
                tasks={sheet.myTasks}
                showBillable={sheet.showBillable}
              />
            ) : (
              <p className="text-sm text-muted-foreground">
                There are no open tasks you can log time on. You can log time on tasks you work on.
              </p>
            )}
            <p className="mt-4 border-t pt-3 text-xs text-muted-foreground">
              Tip: open a task and press <b>Start timer</b>. The timer keeps running while you move
              around the app, and shows under your profile photo on every page.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1">
              <Button asChild variant="outline" size="sm" aria-label="Previous week">
                <Link href={query(addDays(sheet.weekStart, -7))}>
                  <ChevronLeft className="size-4" aria-hidden />
                </Link>
              </Button>
              <p className="min-w-44 text-center font-semibold">
                {range(sheet.days[0]!, sheet.days[6]!)}
              </p>
              <Button asChild variant="outline" size="sm" aria-label="Next week">
                <Link href={query(addDays(sheet.weekStart, 7))}>
                  <ChevronRight className="size-4" aria-hidden />
                </Link>
              </Button>
              {!isThisWeek && (
                <Button asChild variant="ghost" size="sm">
                  <Link href={query(sheet.today)}>This week</Link>
                </Button>
              )}
            </div>
            <form className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="week" value={sheet.weekStart} />
              {sheet.canSeeOthers && (
                <div className="grid gap-1">
                  <Label htmlFor="user" className="text-xs">
                    Person
                  </Label>
                  <select
                    id="user"
                    name="user"
                    defaultValue={userValue}
                    className={cn(selectClass, "h-8 w-44")}
                  >
                    <option value="">Me</option>
                    <option value="all">Everyone</option>
                    {sheet.people
                      .filter((p) => p.userId !== actor.userId)
                      .map((p) => (
                        <option key={p.userId} value={p.userId}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </div>
              )}
              <div className="grid gap-1">
                <Label htmlFor="project" className="text-xs">
                  Project
                </Label>
                <select
                  id="project"
                  name="project"
                  defaultValue={sheet.projectId ?? ""}
                  className={cn(selectClass, "h-8 w-48")}
                >
                  <option value="">All projects</option>
                  {sheet.projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <Button type="submit" size="sm" variant="outline">
                Show
              </Button>
            </form>
          </div>

          <div className="grid gap-4">
            <div className="grid content-start gap-4">
              {/* the week at a glance */}
              <Card>
                <CardContent className="grid gap-4 pt-6">
                  <div className="flex flex-wrap gap-x-8 gap-y-2">
                    <div>
                      <p className="text-xs text-muted-foreground">Total</p>
                      <p className="text-2xl font-bold tabular-nums">
                        {formatEstimate(sheet.total)}
                      </p>
                    </div>
                    {sheet.showBillable && (
                      <div>
                        <p className="text-xs text-muted-foreground">Billable</p>
                        <p className="text-2xl font-bold tabular-nums">
                          {formatEstimate(sheet.billableTotal)}
                        </p>
                      </div>
                    )}
                  </div>
                  <ol className="grid grid-cols-7 gap-2" aria-label="Hours per day">
                    {sheet.days.map((d, i) => {
                      const m = sheet.dayTotals[i]!;
                      return (
                        <li key={d} className="grid gap-1 text-center text-xs">
                          <div className="flex h-24 items-end justify-center rounded-md bg-muted/50 px-1.5">
                            <div
                              className={cn(
                                "w-full rounded-t-[4px]",
                                d === sheet.today ? "bg-primary" : "bg-primary/45",
                              )}
                              style={{ height: m ? `${Math.max(6, (m / max) * 100)}%` : 0 }}
                              title={`${dayLabel(d)}: ${formatEstimate(m)}`}
                            />
                          </div>
                          <span
                            className={cn(
                              "font-semibold tabular-nums",
                              !m && "text-muted-foreground",
                            )}
                          >
                            {m ? formatEstimate(m) : "—"}
                          </span>
                          <span
                            className={cn(
                              "text-muted-foreground",
                              d === sheet.today && "font-bold text-foreground",
                            )}
                          >
                            {dayLabel(d).split(" ")[0]}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </CardContent>
              </Card>

              {sheet.userId === null && sheet.byPerson.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle>By person</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ul className="grid gap-2 text-sm">
                      {sheet.byPerson.map((p) => (
                        <li key={p.person.userId} className="flex items-center gap-3">
                          <Link
                            href={`/dashboard/time?${new URLSearchParams({ week: sheet.weekStart, user: p.person.userId === actor.userId ? "" : p.person.userId, ...(sheet.projectId ? { project: sheet.projectId } : {}) })}`}
                            className="w-40 truncate hover:underline"
                          >
                            {p.person.name}
                          </Link>
                          <div
                            className="h-2 flex-1 overflow-hidden rounded-full bg-muted"
                            aria-hidden
                          >
                            <div
                              className="h-full rounded-full bg-primary"
                              style={{
                                width: `${(p.minutes / Math.max(1, sheet.byPerson[0]!.minutes)) * 100}%`,
                              }}
                            />
                          </div>
                          <span className="w-16 text-right font-semibold tabular-nums">
                            {formatEstimate(p.minutes)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              )}

              {sheet.entries.length === 0 ? (
                <p className="rounded-lg border border-dashed bg-card p-6 text-center text-sm text-muted-foreground">
                  No time logged this week. Start a timer on a task, or log time here.
                </p>
              ) : (
                sheet.days
                  .filter((d) => sheet.entries.some((e) => e.date === d))
                  .reverse()
                  .map((d) => (
                    <section key={d} className="grid gap-2">
                      <h2 className="flex items-baseline justify-between text-sm font-bold">
                        {dayLabel(d)}
                        <span className="tabular-nums text-muted-foreground">
                          {formatEstimate(sheet.dayTotals[sheet.days.indexOf(d)]!)}
                        </span>
                      </h2>
                      <TimeEntryList
                        showBillable={sheet.showBillable}
                        entries={sheet.entries.filter((e) => e.date === d)}
                        back={here}
                        today={sheet.today}
                        showDate={false}
                        showPerson={sheet.userId !== actor.userId}
                      />
                    </section>
                  ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
