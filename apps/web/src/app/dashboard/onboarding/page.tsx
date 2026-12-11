import { getOnboarding, type OnboardingChecklist } from "@obd/application";
import { Check, ClipboardCheck, Trash2, UserRound } from "lucide-react";
import Link from "next/link";
import {
  addOnboardingStepAction,
  deleteOnboardingAction,
  deleteOnboardingStepAction,
  setOnboardingStepDoneAction,
  startOnboardingAction,
} from "@/app/dashboard/people/actions";
import { FormError } from "@/components/form-error";
import { PageHeader } from "@/components/page-header";
import { Notice } from "@/components/time/time-bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { initials } from "@/lib/initials";
import { selectClass } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

function Checklist({
  c,
  canManage,
  mine,
}: {
  c: OnboardingChecklist;
  canManage: boolean;
  mine: boolean;
}) {
  const share = c.total ? c.done / c.total : 0;
  const complete = c.total > 0 && c.done === c.total;
  return (
    <section className="rounded-2xl border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-full bg-secondary text-sm font-bold text-secondary-foreground">
          {initials(c.person.name)}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-bold">
            {mine ? (
              "Your first weeks"
            ) : (
              <Link href={`/dashboard/people/${c.person.userId}`} className="hover:underline">
                {c.person.name}
              </Link>
            )}
          </h2>
          <p className="text-xs text-muted-foreground">
            {complete ? "All done" : `${c.done} of ${c.total} done`}
          </p>
        </div>
        {canManage && (
          <form action={deleteOnboardingAction}>
            <input type="hidden" name="id" value={c.id} />
            <Button type="submit" size="sm" variant="ghost">
              <Trash2 className="size-4" aria-hidden /> Remove
            </Button>
          </form>
        )}
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div
          className={cn("h-full", complete ? "bg-[#1d7a52]" : "bg-brand")}
          style={{ width: `${share * 100}%` }}
        />
      </div>
      <ul className="mt-3 divide-y">
        {c.steps.map((s) => (
          <li key={s.id} className="flex items-center gap-3 py-2">
            {s.canTick ? (
              <form action={setOnboardingStepDoneAction}>
                <input type="hidden" name="id" value={s.id} />
                <input type="hidden" name="done" value={s.done ? "0" : "1"} />
                <button
                  type="submit"
                  aria-label={s.done ? `Mark "${s.label}" not done` : `Mark "${s.label}" done`}
                  className={cn(
                    "flex size-5 items-center justify-center rounded-full border-2",
                    s.done
                      ? "border-[#1d7a52] bg-[#1d7a52] text-white"
                      : "border-muted-foreground/40 hover:border-foreground",
                  )}
                >
                  {s.done && <Check className="size-3" aria-hidden />}
                </button>
              </form>
            ) : (
              <span
                className={cn(
                  "flex size-5 items-center justify-center rounded-full border-2",
                  s.done
                    ? "border-[#1d7a52] bg-[#1d7a52] text-white"
                    : "border-dashed border-muted-foreground/40",
                )}
                aria-hidden
              >
                {s.done && <Check className="size-3" />}
              </span>
            )}
            <span className={cn("flex-1 text-sm", s.done && "text-muted-foreground line-through")}>
              {s.label}
            </span>
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                s.owner === "person"
                  ? "bg-[#e8eefc] text-[#2a4a9b]"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {s.owner === "person" ? (mine ? "You" : c.person.name.split(" ")[0]) : "HR"}
            </span>
            {canManage && (
              <form action={deleteOnboardingStepAction}>
                <input type="hidden" name="id" value={s.id} />
                <button
                  type="submit"
                  aria-label={`Remove "${s.label}"`}
                  className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <Trash2 className="size-3.5" aria-hidden />
                </button>
              </form>
            )}
          </li>
        ))}
      </ul>
      {canManage && (
        <form action={addOnboardingStepAction} className="mt-3 flex flex-wrap gap-2">
          <input type="hidden" name="checklistId" value={c.id} />
          <Input
            name="label"
            maxLength={160}
            placeholder="Add a step"
            required
            className="h-9 min-w-[200px] flex-1"
          />
          <select name="owner" defaultValue="hr" className={cn(selectClass, "h-9 w-auto")}>
            <option value="hr">HR does it</option>
            <option value="person">{c.person.name.split(" ")[0]} does it</option>
          </select>
          <Button type="submit" size="sm" variant="outline">
            Add
          </Button>
        </form>
      )}
    </section>
  );
}

/** Onboarding: a checklist for each new person, ticked off by HR and by the person. */
export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string }>;
}) {
  const { actor, org } = await requireActiveOrg();
  const sp = await searchParams;
  const o = await getOnboarding(getDb(), actor, org.id);
  const open = o.checklists.filter((c) => c.done < c.total);
  const finished = o.checklists.filter((c) => c.total > 0 && c.done === c.total);

  return (
    <div className="grid w-full max-w-[1200px] gap-5">
      <PageHeader eyebrow="People & HR" title="Onboarding" />
      <FormError message={sp.error} />
      <Notice message={sp.message} />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid gap-4">
          {o.checklists.length === 0 ? (
            <div className="grid justify-items-center gap-2 rounded-2xl border bg-card py-12 text-center text-sm text-muted-foreground">
              <ClipboardCheck className="size-6" aria-hidden />
              {o.canManage
                ? "No checklists yet. Start one when someone joins."
                : "You have no onboarding checklist."}
            </div>
          ) : (
            [...open, ...finished].map((c) => (
              <Checklist
                key={c.id}
                c={c}
                canManage={o.canManage}
                mine={c.person.userId === actor.userId}
              />
            ))
          )}
        </div>

        {o.canManage && (
          <section className="rounded-2xl border bg-card p-4 shadow-sm">
            <h2 className="mb-1 flex items-center gap-2 font-bold">
              <UserRound className="size-4 text-muted-foreground" aria-hidden /> Start a checklist
            </h2>
            <p className="mb-3 text-xs text-muted-foreground">
              Starts with the usual steps: appointment letter, EPF and ETF, accounts, meeting the
              team. Change them for each person. Invite them in{" "}
              <Link href="/dashboard/members" className="font-semibold hover:underline">
                Team &amp; access
              </Link>{" "}
              first.
            </p>
            {o.without.length === 0 ? (
              <p className="text-sm text-muted-foreground">Everyone has a checklist.</p>
            ) : (
              <form action={startOnboardingAction} className="grid gap-2">
                <select name="userId" className={selectClass} required defaultValue="">
                  <option value="" disabled>
                    Choose a person
                  </option>
                  {o.without.map((p) => (
                    <option key={p.userId} value={p.userId}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <Button type="submit" className="justify-self-start">
                  Start checklist
                </Button>
              </form>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
