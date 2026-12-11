import { listHolidays, type HolidayRow } from "@obd/application";
import { HOLIDAY_KIND_LABELS, HOLIDAY_KINDS, HOLIDAY_SET_LABELS, HOLIDAY_SETS } from "@obd/domain";
import { CalendarHeart, Download, Trash2 } from "lucide-react";
import Link from "next/link";
import {
  addHolidayAction,
  deleteHolidayAction,
  importHolidaysAction,
  setHolidayDayOffAction,
} from "@/app/dashboard/people/actions";
import { FormError } from "@/components/form-error";
import { SectionTabs } from "@/components/section/section-tabs";
import { PageHeader } from "@/components/page-header";
import { Notice } from "@/components/time/time-bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectClass } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

const KIND_STYLES: Record<string, string> = {
  poya: "bg-[#fff4d6] text-[#8a5a00]",
  mercantile: "bg-[#e3f5ec] text-[#17603f]",
  public: "bg-[#e8eefc] text-[#2a4a9b]",
  company: "bg-[#f3e8fc] text-[#6b2f99]",
};

function dayParts(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  return {
    day: d.getUTCDate(),
    weekday: d.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" }),
    month: d.toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" }),
    weekend: d.getUTCDay() === 0 || d.getUTCDay() === 6,
  };
}

function HolidayItem({
  h,
  today,
  canManage,
  back,
}: {
  h: HolidayRow;
  today: string;
  canManage: boolean;
  back: string;
}) {
  const p = dayParts(h.date);
  const past = h.date < today;
  return (
    <li className={cn("flex flex-wrap items-center gap-3 py-2.5", past && "opacity-55")}>
      <span
        className={cn(
          "flex w-12 shrink-0 flex-col items-center rounded-xl border py-1 leading-tight",
          h.date === today && "border-brand bg-brand/10",
        )}
      >
        <span className="text-lg font-bold tabular-nums">{p.day}</span>
        <span className="text-[11px] text-muted-foreground">{p.weekday}</span>
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{h.name}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
          <span className={cn("rounded-full px-2 py-0.5 font-semibold", KIND_STYLES[h.kind])}>
            {HOLIDAY_KIND_LABELS[h.kind]}
          </span>
          <span className={h.dayOff ? "font-semibold text-foreground" : "text-muted-foreground"}>
            {h.dayOff ? "Closed" : "We're open"}
          </span>
          {p.weekend && <span className="text-muted-foreground">On a weekend</span>}
        </p>
      </div>
      {canManage && (
        <div className="flex items-center gap-1">
          <form action={setHolidayDayOffAction}>
            <input type="hidden" name="id" value={h.id} />
            <input type="hidden" name="dayOff" value={h.dayOff ? "0" : "1"} />
            <input type="hidden" name="back" value={back} />
            <Button type="submit" size="sm" variant="ghost">
              {h.dayOff ? "Mark open" : "Mark closed"}
            </Button>
          </form>
          <form action={deleteHolidayAction}>
            <input type="hidden" name="id" value={h.id} />
            <input type="hidden" name="back" value={back} />
            <Button type="submit" size="sm" variant="ghost" aria-label={`Remove ${h.name}`}>
              <Trash2 className="size-4" aria-hidden />
            </Button>
          </form>
        </div>
      )}
    </li>
  );
}

/** Holidays: Poya days, public and mercantile holidays, and the business's own days off. */
export default async function HolidaysPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; tab?: string; error?: string; message?: string }>;
}) {
  const { actor, org } = await requireActiveOrg();
  const sp = await searchParams;
  const h = await listHolidays(getDb(), actor, org.id, { year: sp.year });
  const thisYear = Number(h.today.slice(0, 4));
  const back = `/dashboard/holidays?year=${h.year}`;
  const tab =
    h.canManage && sp.tab === "add"
      ? "add"
      : h.canManage && sp.tab === "import"
        ? "import"
        : "list";
  const months = [...new Set(h.holidays.map((x) => x.date.slice(0, 7)))];
  const closed = h.holidays.filter((x) => x.dayOff).length;
  // offer the gazetted list until this year has it
  const canImport =
    h.canManage && h.presetYears.includes(h.year) && !h.holidays.some((x) => x.kind !== "company");

  return (
    <div className="grid w-full max-w-[1200px] gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeader eyebrow="People & HR" title="Holidays" />
        <nav
          aria-label="Year"
          className="flex items-center gap-1 rounded-xl border bg-muted/70 p-1"
        >
          {[thisYear - 1, thisYear, thisYear + 1].map((y) => (
            <Link
              key={y}
              href={`/dashboard/holidays?year=${y}${tab === "list" ? "" : `&tab=${tab}`}`}
              aria-current={y === h.year ? "page" : undefined}
              className={cn(
                "rounded-lg px-3 py-1 text-sm font-semibold",
                y === h.year
                  ? "border border-brand/50 bg-card shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {y}
            </Link>
          ))}
        </nav>
      </div>
      {h.canManage && (
        <SectionTabs
          active={tab}
          tabs={[
            { key: "list", label: "Holidays", href: back },
            { key: "import", label: "Sri Lanka list", href: `${back}&tab=import` },
            { key: "add", label: "Add a day", href: `${back}&tab=add`, create: true },
          ]}
        />
      )}
      <FormError message={sp.error} />
      <Notice message={sp.message} />

      {tab === "list" && (
        <section className="rounded-2xl border bg-card px-5 py-4 shadow-sm">
          <p className="mb-2 text-sm text-muted-foreground">
            {h.holidays.length === 0
              ? `No holidays for ${h.year} yet.`
              : `${h.holidays.length} days in ${h.year}, closed on ${closed}. Leave doesn't count the days we're closed.`}
          </p>
          {h.holidays.length === 0 ? (
            <div className="grid justify-items-center gap-2 py-10 text-center text-sm text-muted-foreground">
              <CalendarHeart className="size-6" aria-hidden />
              {canImport
                ? "Add Sri Lanka's gazetted holidays in the Sri Lanka list tab."
                : h.canManage
                  ? "Add your holidays in the Add a day tab."
                  : "HR hasn't added the holidays yet."}
            </div>
          ) : (
            months.map((m) => (
              <div key={m}>
                <h2 className="mt-3 text-xs font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                  {dayParts(`${m}-01`).month}
                </h2>
                <ul className="divide-y">
                  {h.holidays
                    .filter((x) => x.date.startsWith(m))
                    .map((x) => (
                      <HolidayItem
                        key={x.id}
                        h={x}
                        today={h.today}
                        canManage={h.canManage}
                        back={back}
                      />
                    ))}
                </ul>
              </div>
            ))
          )}
        </section>
      )}

      {tab === "import" && (
        <div className="w-full max-w-xl">
          {canImport ? (
            <section className="rounded-2xl border bg-card p-5 shadow-sm">
              <h2 className="mb-1 flex items-center gap-2 font-bold">
                <Download className="size-4 text-muted-foreground" aria-hidden /> Sri Lanka {h.year}
              </h2>
              <p className="mb-3 text-xs text-muted-foreground">
                Adds the gazetted Poya, public and mercantile holidays. Days already on the list
                stay as they are. The government can move a day by gazette notice, so check before
                the day.
              </p>
              <form action={importHolidaysAction} className="grid gap-2">
                <input type="hidden" name="year" value={h.year} />
                <input type="hidden" name="back" value={`${back}&tab=import`} />
                <input type="hidden" name="done" value={back} />
                {HOLIDAY_SETS.map((s, i) => (
                  <label key={s} className="flex items-start gap-2 text-sm">
                    <input
                      type="radio"
                      name="set"
                      value={s}
                      defaultChecked={i === 0}
                      className="mt-1"
                    />
                    {HOLIDAY_SET_LABELS[s]}
                  </label>
                ))}
                <Button type="submit" className="mt-1 justify-self-start">
                  Add {h.year} holidays
                </Button>
              </form>
            </section>
          ) : (
            <p className="rounded-2xl border border-dashed bg-card p-6 text-center text-sm text-muted-foreground">
              {h.presetYears.includes(h.year)
                ? `Sri Lanka's ${h.year} holidays are already on the list.`
                : `We don't have the gazetted list for ${h.year} yet. Add its days in Add a day.`}
            </p>
          )}
        </div>
      )}

      {tab === "add" && (
        <section className="w-full max-w-xl rounded-2xl border bg-card p-5 shadow-sm">
          <h2 className="mb-3 font-bold">Add a day</h2>
          <form action={addHolidayAction} className="grid gap-3">
            <input type="hidden" name="back" value={`${back}&tab=add`} />
            <input type="hidden" name="done" value={back} />
            <div className="grid gap-1.5">
              <Label htmlFor="hol-name">Name</Label>
              <Input
                id="hol-name"
                name="name"
                maxLength={80}
                placeholder="Company anniversary"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="grid gap-1.5">
                <Label htmlFor="hol-date">Date</Label>
                <Input
                  id="hol-date"
                  name="date"
                  type="date"
                  required
                  defaultValue={h.year === thisYear ? h.today : `${h.year}-01-01`}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="hol-kind">Kind</Label>
                <select id="hol-kind" name="kind" defaultValue="company" className={selectClass}>
                  {HOLIDAY_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {HOLIDAY_KIND_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="dayOff" defaultChecked /> We&apos;re closed that day
            </label>
            <Button type="submit" className="justify-self-start">
              Add day
            </Button>
          </form>
        </section>
      )}
    </div>
  );
}
