import {
  getOnboarding,
  getOnboardingTemplate,
  type OnboardingChecklist,
  type OnboardingTemplate,
} from "@obd/application";
import { Avatar } from "@/components/profile/avatar";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ClipboardCheck,
  ListChecks,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import {
  addOnboardingStepAction,
  addTemplateStepAction,
  deleteOnboardingAction,
  deleteOnboardingStepAction,
  deleteTemplateStepAction,
  moveTemplateStepAction,
  resetOnboardingTemplateAction,
  setOnboardingAutoAction,
  setOnboardingStepDoneAction,
  startOnboardingAction,
  updateTemplateStepAction,
} from "@/app/dashboard/people/actions";
import { FormError } from "@/components/form-error";
import { SectionTabs } from "@/components/section/section-tabs";
import { PageHeader } from "@/components/page-header";
import { Notice } from "@/components/time/time-bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
        <Avatar
          name={c.person.name}
          userId={c.person.userId}
          className="flex size-10 items-center justify-center rounded-full bg-secondary text-sm font-bold text-secondary-foreground"
        />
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
        <details className="group mt-3">
          <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground [&::-webkit-details-marker]:hidden">
            <Plus className="size-3.5" aria-hidden /> Add a step
          </summary>
          <form action={addOnboardingStepAction} className="mt-2 flex flex-wrap gap-2">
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
            <Button type="submit" size="sm">
              Add
            </Button>
          </form>
        </details>
      )}
    </section>
  );
}

/** Onboarding: a checklist for each new person, ticked off by HR and by the person. */
export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; edit?: string; error?: string; message?: string }>;
}) {
  const { actor, org } = await requireActiveOrg();
  const sp = await searchParams;
  const o = await getOnboarding(getDb(), actor, org.id);
  const open = o.checklists.filter((c) => c.done < c.total);
  const finished = o.checklists.filter((c) => c.total > 0 && c.done === c.total);
  const starting = o.canManage && sp.tab === "start";
  const templating = o.canManage && sp.tab === "template";
  const template = o.canManage ? await getOnboardingTemplate(getDb(), actor, org.id) : null;

  return (
    <div className="grid w-full gap-4">
      <PageHeader eyebrow="People & HR" title="Onboarding" />
      {o.canManage && (
        <SectionTabs
          active={starting ? "start" : templating ? "template" : "list"}
          tabs={[
            { key: "list", label: "Checklists", href: "/dashboard/onboarding" },
            {
              key: "template",
              label: "Template",
              href: "/dashboard/onboarding?tab=template",
              count: template?.steps.length,
            },
            {
              key: "start",
              label: "Start a checklist",
              href: "/dashboard/onboarding?tab=start",
              create: true,
            },
          ]}
        />
      )}
      <FormError message={sp.error} />
      <Notice message={sp.message} />

      {templating && template && <TemplateEditor t={template} editing={sp.edit} />}

      {!starting && !templating && (
        <div className="grid gap-4">
          {o.checklists.length === 0 ? (
            <div className="grid justify-items-center gap-2 rounded-2xl border bg-card py-12 text-center text-sm text-muted-foreground">
              <ClipboardCheck className="size-6" aria-hidden />
              {o.canManage
                ? template?.auto
                  ? "No checklists yet. One starts by itself when someone joins through an invitation."
                  : "No checklists yet. Start one when someone joins."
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
      )}
      {starting && (
        <section className="w-full max-w-xl rounded-2xl border bg-card p-5 shadow-sm">
          <h2 className="mb-1 flex items-center gap-2 font-bold">
            <UserRound className="size-4 text-muted-foreground" aria-hidden /> Start a checklist
          </h2>
          <p className="mb-3 text-xs text-muted-foreground">
            Starts with the steps in your{" "}
            <Link
              href="/dashboard/onboarding?tab=template"
              className="font-semibold hover:underline"
            >
              template
            </Link>
            , which you can change for each person afterwards.
            {template?.auto
              ? " People who join through an invitation get one by themselves."
              : ""}{" "}
            Invite them in{" "}
            <Link href="/dashboard/members" className="font-semibold hover:underline">
              Team &amp; access
            </Link>{" "}
            first.
          </p>
          {o.without.length === 0 ? (
            <p className="text-sm text-muted-foreground">Everyone has a checklist.</p>
          ) : (
            <form action={startOnboardingAction} className="grid gap-2">
              <input type="hidden" name="back" value="/dashboard/onboarding?tab=start" />
              <input type="hidden" name="done" value="/dashboard/onboarding" />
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
  );
}

const OWNER_LABEL = { hr: "HR does it", person: "The new person does it" } as const;

/** The business's own checklist, copied for every new person. */
function TemplateEditor({ t, editing }: { t: OnboardingTemplate; editing?: string }) {
  const back = "/dashboard/onboarding?tab=template";
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="rounded-2xl border bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-bold">
              <ListChecks className="size-4 text-muted-foreground" aria-hidden /> Your checklist
              template
            </h2>
            <p className="text-xs text-muted-foreground">
              {t.custom
                ? "Every new checklist starts with these steps. Checklists already started keep their own."
                : "These are the usual steps. Change any of them and the list becomes your own."}
            </p>
          </div>
          {t.custom && (
            <details className="relative">
              <summary className="inline-flex h-8 cursor-pointer list-none items-center gap-1.5 rounded-full border bg-background px-3 shadow-xs text-sm font-medium hover:bg-muted [&::-webkit-details-marker]:hidden">
                <RotateCcw className="size-3.5" aria-hidden /> Use the usual steps
              </summary>
              <form
                action={resetOnboardingTemplateAction}
                className="absolute right-0 z-10 mt-1 grid w-64 gap-2 rounded-xl border bg-card p-3 text-sm shadow-lg"
              >
                <input type="hidden" name="back" value={back} />
                <p>Replace your steps with the usual ones? Started checklists don&apos;t change.</p>
                <Button type="submit" size="sm" variant="destructive">
                  Yes, use the usual steps
                </Button>
              </form>
            </details>
          )}
        </div>

        {t.steps.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
            No steps. New checklists will start empty. Add a step below.
          </p>
        ) : (
          <ol className="mt-4 divide-y rounded-xl border">
            {t.steps.map((s, i) => (
              <li key={s.key} className="group grid gap-2 px-3 py-2.5">
                <div className="flex items-center gap-3">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1 text-sm">{s.label}</span>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                      s.owner === "person"
                        ? "bg-[#e8f1ff] text-[#1d4f91]"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {s.owner === "person" ? "New person" : "HR"}
                  </span>
                  <span className="flex shrink-0 gap-0.5">
                    <Link
                      href={`${back}&edit=${s.key}`}
                      scroll={false}
                      aria-label={`Edit "${s.label}"`}
                      className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <Pencil className="size-3.5" aria-hidden />
                    </Link>
                    {(["up", "down"] as const).map((dir) => {
                      const off = dir === "up" ? i === 0 : i === t.steps.length - 1;
                      const Icon = dir === "up" ? ArrowUp : ArrowDown;
                      return (
                        <form key={dir} action={moveTemplateStepAction}>
                          <input type="hidden" name="back" value={back} />
                          <input type="hidden" name="key" value={s.key} />
                          <input type="hidden" name="direction" value={dir} />
                          <button
                            type="submit"
                            disabled={off}
                            aria-label={`Move "${s.label}" ${dir}`}
                            className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30 disabled:hover:bg-transparent"
                          >
                            <Icon className="size-3.5" aria-hidden />
                          </button>
                        </form>
                      );
                    })}
                    <form action={deleteTemplateStepAction}>
                      <input type="hidden" name="back" value={back} />
                      <input type="hidden" name="key" value={s.key} />
                      <button
                        type="submit"
                        aria-label={`Remove "${s.label}"`}
                        className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                      </button>
                    </form>
                  </span>
                </div>
                {editing === s.key && (
                  <form action={updateTemplateStepAction} className="ml-9 flex flex-wrap gap-2">
                    <input type="hidden" name="back" value={back} />
                    <input type="hidden" name="key" value={s.key} />
                    <Input
                      name="label"
                      defaultValue={s.label}
                      maxLength={160}
                      required
                      autoFocus
                      aria-label="Step"
                      className="h-9 min-w-[200px] flex-1"
                    />
                    <select
                      name="owner"
                      defaultValue={s.owner}
                      aria-label="Who does it"
                      className={cn(selectClass, "h-9 w-auto")}
                    >
                      <option value="hr">{OWNER_LABEL.hr}</option>
                      <option value="person">{OWNER_LABEL.person}</option>
                    </select>
                    <Button type="submit" size="sm">
                      Save
                    </Button>
                    <Button asChild size="sm" variant="ghost">
                      <Link href={back} scroll={false}>
                        Cancel
                      </Link>
                    </Button>
                  </form>
                )}
              </li>
            ))}
          </ol>
        )}

        <form action={addTemplateStepAction} className="mt-4 flex flex-wrap gap-2">
          <input type="hidden" name="back" value={back} />
          <Input
            name="label"
            maxLength={160}
            placeholder="Add a step, e.g. Uniform and name badge given"
            required
            aria-label="New step"
            className="h-9 min-w-[200px] flex-1"
          />
          <select
            name="owner"
            defaultValue="hr"
            aria-label="Who does it"
            className={cn(selectClass, "h-9 w-auto")}
          >
            <option value="hr">{OWNER_LABEL.hr}</option>
            <option value="person">{OWNER_LABEL.person}</option>
          </select>
          <Button type="submit" size="sm">
            <Plus className="size-3.5" aria-hidden /> Add step
          </Button>
        </form>
      </section>

      <aside className="grid content-start gap-4">
        <section className="rounded-2xl border bg-card p-5 shadow-sm">
          <h2 className="font-bold">When someone joins</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t.auto
              ? "A checklist from this template starts by itself when someone accepts an invitation."
              : "Checklists only start when you start one in Start a checklist."}
          </p>
          <form action={setOnboardingAutoAction} className="mt-3">
            <input type="hidden" name="back" value={back} />
            <input type="hidden" name="auto" value={t.auto ? "0" : "1"} />
            <Button type="submit" size="sm" variant="outline">
              {t.auto ? "Stop starting them by themselves" : "Start one for everyone who joins"}
            </Button>
          </form>
        </section>
        <section className="rounded-2xl border bg-card p-5 text-sm text-muted-foreground shadow-sm">
          <h2 className="mb-1 font-bold text-foreground">Who ticks what</h2>
          <p>
            <b className="text-foreground">HR</b> steps are ticked by whoever runs People &amp; HR.{" "}
            <b className="text-foreground">New person</b> steps show on the new person&apos;s Home,
            and they tick them off themselves.
          </p>
        </section>
      </aside>
    </div>
  );
}
