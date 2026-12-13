import { AppError, getDeal } from "@obd/application";
import { SOURCE_LABELS, STAGE_CHANCE, STAGE_LABELS } from "@obd/domain";
import { FileText, FolderKanban, Pencil, Trophy, UserPlus, XCircle } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormError } from "@/components/form-error";
import { BackLink, PageHeader } from "@/components/page-header";
import { DealForm } from "@/components/sales/deal-form";
import { FollowUpsCard } from "@/components/sales/follow-ups-card";
import { Notice } from "@/components/time/time-bits";
import { Button } from "@/components/ui/button";
import { Attachments } from "@/components/files/attachments";
import { RichText } from "@/components/notes/rich-text";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import {
  deleteDealAction,
  makeClientAction,
  makeProjectAction,
  makeQuoteAction,
  setStageAction,
} from "../actions";

const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

export default async function DealPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edit?: string; error?: string; message?: string }>;
}) {
  const { actor, org } = await requireActiveOrg();
  const { id } = await params;
  const { edit, error, message } = await searchParams;
  const d = await getDeal(getDb(), actor, org.id, id).catch((e) => {
    if (e instanceof AppError) notFound();
    throw e;
  });
  const open = d.stage !== "won" && d.stage !== "lost";
  const currency = d.currency;

  return (
    <div className="grid w-full max-w-5xl gap-4">
      <BackLink href="/dashboard/sales" current={d.title}>
        Deals pipeline
      </BackLink>
      <PageHeader eyebrow={`${STAGE_LABELS[d.stage]} · ${d.who}`} title={d.title} />
      <FormError message={error} />
      <Notice message={message} />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid content-start gap-4">
          <Card>
            <CardContent className="flex flex-wrap items-center gap-x-8 gap-y-3 pt-6 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">Value</p>
                <p className="text-2xl font-bold tabular-nums">{formatMoney(d.value, currency)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Stage</p>
                <p
                  className={cn(
                    "font-bold",
                    d.stage === "won" && "text-[#13703f]",
                    d.stage === "lost" && "text-destructive",
                  )}
                >
                  {STAGE_LABELS[d.stage]}
                  {open && (
                    <span className="font-normal text-muted-foreground">
                      {" "}
                      · {STAGE_CHANCE[d.stage]}% chance
                    </span>
                  )}
                </p>
              </div>
              {d.source && (
                <div>
                  <p className="text-xs text-muted-foreground">Came from</p>
                  <p className="font-semibold">{SOURCE_LABELS[d.source]}</p>
                </div>
              )}
              {d.stage === "lost" && d.lostReason && (
                <div className="basis-full rounded-md bg-destructive/10 px-3 py-2 text-destructive">
                  Lost: {d.lostReason}
                </div>
              )}
              {d.followUpLate && (
                <div className="basis-full rounded-md bg-[#fff3d6] px-3 py-2 font-semibold text-[#8a4b05]">
                  Follow-up due{" "}
                  {new Date(`${d.followUpDate}T00:00:00Z`).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "short",
                    timeZone: "UTC",
                  })}
                  {d.nextStep ? `: ${d.nextStep}` : ""}
                </div>
              )}
            </CardContent>
          </Card>

          <FollowUpsCard
            actor={actor}
            orgId={org.id}
            dealId={d.id}
            back={`/dashboard/sales/${d.id}`}
          />

          {d.canEdit && edit === "1" ? (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <CardTitle>Edit details</CardTitle>
                <Button asChild variant="ghost" size="sm">
                  <Link href={`/dashboard/sales/${d.id}`}>Cancel</Link>
                </Button>
              </CardHeader>
              <CardContent>
                <DealForm
                  deal={d}
                  clients={d.clients}
                  people={d.people}
                  meId={actor.userId}
                  currency={currency}
                />
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <CardTitle>Details</CardTitle>
                {d.canEdit && (
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/dashboard/sales/${d.id}?edit=1`}>
                      <Pencil className="size-3.5" aria-hidden /> Edit
                    </Link>
                  </Button>
                )}
              </CardHeader>
              <CardContent>
                <dl className="grid gap-x-8 text-sm sm:grid-cols-2">
                  {(
                    [
                      ["Name", d.title],
                      [d.isLead ? "Lead" : "Client", d.who],
                      ...(d.isLead
                        ? ([
                            ["Lead's email", d.leadEmail],
                            ["Lead's phone", d.leadPhone],
                          ] as const)
                        : []),
                      ["Looked after by", d.owner?.name ?? null],
                      [
                        "Expected to close",
                        d.expectedCloseDate ? shortDate(d.expectedCloseDate) : null,
                      ],
                      ["Next step", d.nextStep],
                      ["Follow up on", d.followUpDate ? shortDate(d.followUpDate) : null],
                    ] as const
                  ).map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-4 border-b py-2">
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="text-right font-medium">
                        {value || <span className="text-muted-foreground">—</span>}
                      </dd>
                    </div>
                  ))}
                </dl>
                {d.notes && (
                  <div className="mt-4 rounded-xl bg-muted/50 px-4 py-3">
                    <p className="mb-1 text-xs font-semibold text-muted-foreground uppercase">
                      Notes
                    </p>
                    <RichText text={d.notes} />
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>

        <aside className="grid content-start gap-4">
          {d.canEdit && open && (
            <Card>
              <CardHeader>
                <CardTitle>Close the deal</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3">
                <form action={setStageAction}>
                  <input type="hidden" name="id" value={d.id} />
                  <input type="hidden" name="stage" value="won" />
                  <Button type="submit" className="w-full bg-[#16a34a] hover:bg-[#15803d]">
                    <Trophy className="size-4" aria-hidden /> Mark as won
                  </Button>
                </form>
                <form action={setStageAction} className="grid gap-2">
                  <input type="hidden" name="id" value={d.id} />
                  <input type="hidden" name="stage" value="lost" />
                  <Input
                    name="lostReason"
                    maxLength={300}
                    placeholder="Why was it lost? (optional)"
                    aria-label="Why was it lost"
                  />
                  <Button type="submit" variant="outline" className="w-full">
                    <XCircle className="size-4" aria-hidden /> Mark as lost
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}
          {d.canEdit && !open && (
            <Card>
              <CardContent className="pt-6">
                <form action={setStageAction}>
                  <input type="hidden" name="id" value={d.id} />
                  <input type="hidden" name="stage" value="negotiation" />
                  <Button type="submit" variant="outline" className="w-full">
                    Reopen the deal
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          <Attachments
            actor={actor}
            orgId={org.id}
            ownerType="deal"
            ownerId={d.id}
            back={`/dashboard/sales/${d.id}`}
            title="Files"
          />

          <Card>
            <CardHeader>
              <CardTitle>Turn it into</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm">
              {d.contactId ? (
                <p className="flex items-center gap-2">
                  <UserPlus className="size-4 text-muted-foreground" aria-hidden />
                  Client:{" "}
                  <Link
                    href={`/dashboard/clients/${d.contactId}`}
                    className="font-semibold text-primary hover:underline"
                  >
                    {d.who}
                  </Link>
                </p>
              ) : d.canMakeClient ? (
                <form action={makeClientAction}>
                  <input type="hidden" name="id" value={d.id} />
                  <Button type="submit" variant="outline" className="w-full">
                    <UserPlus className="size-4" aria-hidden /> Add {d.who} as a client
                  </Button>
                </form>
              ) : (
                <p className="text-muted-foreground">{d.who} isn&apos;t a client yet.</p>
              )}

              {d.quote ? (
                <p className="flex items-center gap-2">
                  <FileText className="size-4 text-muted-foreground" aria-hidden />
                  Quote:{" "}
                  <Link
                    href={`/dashboard/finance/quotes/${d.quote.id}`}
                    className="font-semibold text-primary hover:underline"
                  >
                    {d.quote.number ?? "Draft quote"}
                  </Link>
                  <span className="text-muted-foreground">({d.quote.status})</span>
                </p>
              ) : d.canMakeQuote ? (
                <form action={makeQuoteAction}>
                  <input type="hidden" name="id" value={d.id} />
                  <Button type="submit" variant="outline" className="w-full">
                    <FileText className="size-4" aria-hidden /> Make a quote
                  </Button>
                  <p className="mt-1 text-xs text-muted-foreground">
                    A draft quote with this deal&apos;s name and value, ready to edit and send.
                  </p>
                </form>
              ) : (
                !d.contactId && (
                  <p className="text-xs text-muted-foreground">
                    Add them as a client to make a quote.
                  </p>
                )
              )}

              {d.project ? (
                <p className="flex items-center gap-2">
                  <FolderKanban className="size-4 text-muted-foreground" aria-hidden />
                  Project:{" "}
                  <Link
                    href={`/dashboard/projects/${d.project.id}`}
                    className="font-semibold text-primary hover:underline"
                  >
                    {d.project.name}
                  </Link>
                </p>
              ) : d.canMakeProject ? (
                <form action={makeProjectAction}>
                  <input type="hidden" name="id" value={d.id} />
                  <Button type="submit" className="w-full">
                    <FolderKanban className="size-4" aria-hidden /> Start the project
                  </Button>
                </form>
              ) : (
                <p className="text-xs text-muted-foreground">
                  When the deal is won you can start a project from it.
                </p>
              )}
            </CardContent>
          </Card>

          {d.canDelete && (
            <form action={deleteDealAction}>
              <input type="hidden" name="id" value={d.id} />
              <Button type="submit" variant="ghost" size="sm" className="text-muted-foreground">
                Delete this deal
              </Button>
            </form>
          )}
        </aside>
      </div>
    </div>
  );
}
