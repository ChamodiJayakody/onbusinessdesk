import { listFollowUps } from "@obd/application";
import { PhoneCall } from "lucide-react";
import Link from "next/link";
import { FormError } from "@/components/form-error";
import { PageHeader } from "@/components/page-header";
import { FollowUpForm, FollowUpRow } from "@/components/sales/follow-ups";
import { SectionTabs } from "@/components/section/section-tabs";
import { Notice } from "@/components/time/time-bits";
import { cn } from "@/lib/utils";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

/** Follow-ups: calls, meetings, emails and visits to make, by day. */
export default async function FollowUpsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; mine?: string; error?: string; message?: string }>;
}) {
  const { actor, org } = await requireActiveOrg();
  const sp = await searchParams;
  const adding = sp.view === "new";
  const f = await listFollowUps(getDb(), actor, org.id, {
    view: adding ? undefined : sp.view,
    mine: sp.mine,
  });
  const mineOnly = sp.mine === "1";
  const qs = (view: string, mine = mineOnly) =>
    `/dashboard/follow-ups?view=${view}${mine ? "&mine=1" : ""}`;
  const back = qs(f.view);

  return (
    <div className="grid w-full max-w-[1200px] gap-5">
      <PageHeader eyebrow="Sales & CRM" title="Follow-ups" />
      <FormError message={sp.error} />
      <Notice message={sp.message} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionTabs
          active={adding ? "new" : f.view}
          tabs={[
            { key: "due", href: qs("due"), label: "Due", count: f.counts.due },
            { key: "upcoming", href: qs("upcoming"), label: "Upcoming", count: f.counts.upcoming },
            { key: "done", href: qs("done"), label: "Done" },
            ...(f.canCreate
              ? [
                  {
                    key: "new",
                    href: "/dashboard/follow-ups?view=new",
                    label: "New follow-up",
                    create: true,
                  },
                ]
              : []),
          ]}
        />
        {f.seeAll && !adding && (
          <Link
            href={qs(f.view, !mineOnly)}
            className={cn(
              "rounded-full border px-3 py-1.5 text-xs font-semibold",
              mineOnly ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted",
            )}
          >
            {mineOnly ? "Only mine ✓" : "Only mine"}
          </Link>
        )}
      </div>

      {adding && f.canCreate ? (
        <section className="w-full max-w-xl rounded-xl border bg-card p-5">
          <h2 className="mb-3 font-bold">New follow-up</h2>
          <FollowUpForm
            today={f.today}
            back="/dashboard/follow-ups?view=new"
            done={qs("upcoming")}
            people={f.people}
            deals={f.deals}
            contacts={f.contacts}
            meId={actor.userId}
          />
        </section>
      ) : (
        <section className="rounded-xl border bg-card px-4">
          {f.view === "due" && f.counts.overdue > 0 && (
            <p className="border-b py-2.5 text-sm font-semibold text-[#c4272d]">
              {f.counts.overdue} late
            </p>
          )}
          {f.items.length === 0 ? (
            <div className="grid justify-items-center gap-2 py-12 text-center text-sm text-muted-foreground">
              <PhoneCall className="size-6" aria-hidden />
              {f.view === "due"
                ? "Nothing due. Nice."
                : f.view === "upcoming"
                  ? "No follow-ups planned."
                  : "Nothing done yet."}
            </div>
          ) : (
            <ul className="divide-y">
              {f.items.map((item) => (
                <FollowUpRow key={item.id} f={item} today={f.today} back={back} />
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
