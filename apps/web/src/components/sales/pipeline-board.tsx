"use client";

import type { DealCard } from "@obd/application";
import { DEAL_STAGES, STAGE_LABELS, type DealStage } from "@obd/domain";
import { CalendarClock, FileText, FolderKanban, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { moveDealAction } from "@/app/dashboard/sales/actions";
import { Avatar } from "@/components/profile/avatar";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

const COLUMN_TINT: Record<DealStage, string> = {
  lead: "bg-[#64748b]",
  contacted: "bg-[#2563eb]",
  proposal: "bg-[#7c3aed]",
  negotiation: "bg-[#d97706]",
  won: "bg-[#16a34a]",
  lost: "bg-[#dc2626]",
};

const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

/** Puts a card into a column at an index, giving it the stage. */
function place(list: DealCard[], id: string, stage: DealStage, index: number) {
  const card = list.find((d) => d.id === id);
  if (!card) return list;
  const rest = list.filter((d) => d.id !== id);
  const column = rest.filter((d) => d.stage === stage);
  const others = rest.filter((d) => d.stage !== stage);
  column.splice(index, 0, { ...card, stage });
  return [...others, ...column];
}

/**
 * The pipeline as columns. Drag a card to another column or between cards; on phones (or with
 * the keyboard) use the card's "Move to" menu. Changes show at once and are saved in the background.
 */
export function PipelineBoard({
  deals: initial,
  currency,
  canCreate,
}: {
  deals: DealCard[];
  currency: string;
  canCreate: boolean;
}) {
  const router = useRouter();
  const [deals, setDeals] = useState(initial);
  // fresh cards from the server (after a save or a filter) replace the local copy
  const [shown, setShown] = useState(initial);
  if (shown !== initial) {
    setShown(initial);
    setDeals(initial);
  }
  const [dragging, setDraggingState] = useState<string | null>(null);
  // the dragged card, readable at once in the browser's drag events (state updates come later)
  const dragRef = useRef<string | null>(null);
  const overRef = useRef<{ stage: DealStage; index: number } | null>(null);
  const setDragging = (id: string | null) => {
    dragRef.current = id;
    setDraggingState(id);
  };
  const setOverBoth = (v: { stage: DealStage; index: number } | null) => {
    overRef.current = v;
    setOver(v);
  };
  const [over, setOver] = useState<{ stage: DealStage; index: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startSaving] = useTransition();

  const move = (id: string, stage: DealStage, index: number) => {
    const card = deals.find((d) => d.id === id);
    if (!card || !card.canEdit) return;
    let lostReason: string | undefined;
    if (stage === "lost" && card.stage !== "lost") {
      const answer = window.prompt("Why was this deal lost? (optional)", "");
      if (answer === null) return; // cancelled
      lostReason = answer;
    }
    const before = deals;
    const next = place(deals, id, stage, index);
    setDeals(next);
    const column = next.filter((d) => d.stage === stage);
    const at = column.findIndex((d) => d.id === id);
    setError(null);
    startSaving(async () => {
      const r = await moveDealAction(
        id,
        stage,
        column[at - 1]?.id ?? null,
        column[at + 1]?.id ?? null,
        lostReason,
      );
      if (!r.ok) {
        setDeals(before);
        setError(r.error);
      } else router.refresh(); // the numbers at the top
    });
  };

  return (
    <div className="grid gap-2">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-3">
        {DEAL_STAGES.map((stage) => {
          const column = deals.filter((d) => d.stage === stage);
          const total = column.reduce((s, d) => s + BigInt(d.valueMinor), 0n);
          const isOver = over?.stage === stage;
          return (
            <section
              key={stage}
              aria-label={STAGE_LABELS[stage]}
              className={cn(
                "flex w-[256px] shrink-0 snap-start flex-col rounded-xl bg-muted/60 p-2 transition-colors",
                isOver && "bg-secondary ring-2 ring-primary/40",
              )}
              onDragOver={(e) => {
                const draggingId = dragRef.current;
                if (!draggingId) return;
                e.preventDefault();
                // where among the cards is the pointer?
                const cards = [
                  ...e.currentTarget.querySelectorAll<HTMLElement>("[data-card]"),
                ].filter((el) => el.dataset.card !== draggingId);
                const index = cards.findIndex((el) => {
                  const r = el.getBoundingClientRect();
                  return e.clientY < r.top + r.height / 2;
                });
                setOverBoth({ stage, index: index === -1 ? cards.length : index });
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setOverBoth(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                const id = dragRef.current;
                const target = overRef.current;
                if (id && target) move(id, target.stage, target.index);
                setDragging(null);
                setOverBoth(null);
              }}
            >
              <header className="flex items-center gap-2 px-1.5 pt-1 pb-2">
                <span className={cn("size-2.5 rounded-full", COLUMN_TINT[stage])} aria-hidden />
                <h2 className="text-sm font-bold">{STAGE_LABELS[stage]}</h2>
                <span className="rounded-full bg-card px-1.5 text-xs font-semibold text-muted-foreground tabular-nums">
                  {column.length}
                </span>
                {canCreate && stage !== "won" && stage !== "lost" && (
                  <Link
                    href={`/dashboard/sales?new=1&stage=${stage}`}
                    scroll={false}
                    aria-label={`Add a deal to ${STAGE_LABELS[stage]}`}
                    className="ml-auto flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-card hover:text-foreground"
                  >
                    <Plus className="size-4" aria-hidden />
                  </Link>
                )}
              </header>
              <p className="px-1.5 pb-2 text-xs font-semibold text-muted-foreground tabular-nums">
                {formatMoney((Number(total) / 100).toFixed(2), currency)}
                {(stage === "won" || stage === "lost") && " · last 30 days"}
              </p>
              <ol className="grid min-h-16 content-start gap-2">
                {column.map((d, i) => (
                  <li key={d.id} data-card={d.id}>
                    {isOver && over.index === i && dragging !== d.id && <DropLine />}
                    <Card
                      deal={d}
                      currency={currency}
                      dragging={dragging === d.id}
                      onDragStart={() => setDragging(d.id)}
                      onDragEnd={() => {
                        setDragging(null);
                        setOverBoth(null);
                      }}
                      onMove={(s) =>
                        move(d.id, s, deals.filter((x) => x.stage === s && x.id !== d.id).length)
                      }
                    />
                  </li>
                ))}
                {isOver && over.index >= column.filter((d) => d.id !== dragging).length && (
                  <DropLine />
                )}
                {column.length === 0 && !isOver && (
                  <li className="rounded-lg border border-dashed px-3 py-5 text-center text-xs text-muted-foreground">
                    {stage === "won"
                      ? "Wins show here"
                      : stage === "lost"
                        ? "Nothing lost lately"
                        : "Drop deals here"}
                  </li>
                )}
              </ol>
            </section>
          );
        })}
      </div>
    </div>
  );
}

const DropLine = () => <div className="mb-2 h-1 rounded-full bg-primary" aria-hidden />;

function Card({
  deal: d,
  currency,
  dragging,
  onDragStart,
  onDragEnd,
  onMove,
}: {
  deal: DealCard;
  currency: string;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onMove: (stage: DealStage) => void;
}) {
  return (
    <article
      draggable={d.canEdit}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", d.id);
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      className={cn(
        "group grid gap-2 rounded-lg border bg-card p-3 text-sm shadow-[0_1px_2px_rgb(17_24_39/0.06)] transition",
        d.canEdit && "cursor-grab active:cursor-grabbing hover:shadow-md",
        dragging && "rotate-1 opacity-50",
      )}
    >
      <Link
        href={`/dashboard/sales/${d.id}`}
        className="font-semibold leading-snug hover:underline"
        draggable={false}
      >
        {d.title}
      </Link>
      <p className="truncate text-muted-foreground">
        {d.who}
        {d.isLead && (
          <span className="ml-1 rounded bg-muted px-1 text-[10px] font-semibold uppercase">
            lead
          </span>
        )}
      </p>
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold tabular-nums">{formatMoney(d.value, currency)}</span>
        <span className="flex items-center gap-1.5 text-muted-foreground">
          {d.hasQuote && <FileText className="size-3.5" aria-label="Has a quote" />}
          {d.hasProject && <FolderKanban className="size-3.5" aria-label="Has a project" />}
          {d.owner && (
            <Avatar name={d.owner.name} userId={d.owner.userId} className="size-6 text-[10px]" />
          )}
        </span>
      </div>
      {(d.followUpDate || d.nextStep) && d.stage !== "won" && d.stage !== "lost" && (
        <p
          className={cn(
            "flex items-center gap-1.5 rounded-md bg-muted/70 px-2 py-1 text-xs",
            d.followUpLate && "bg-destructive/10 font-semibold text-destructive",
          )}
        >
          <CalendarClock className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">
            {d.followUpDate && `${shortDate(d.followUpDate)}${d.nextStep ? " · " : ""}`}
            {d.nextStep}
          </span>
        </p>
      )}
      {d.canEdit && (
        <label className="flex items-center gap-1 text-xs text-muted-foreground md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100">
          <span className="sr-only md:not-sr-only">Move to</span>
          <select
            value={d.stage}
            onChange={(e) => onMove(e.target.value as DealStage)}
            aria-label={`Move ${d.title} to`}
            className="rounded border bg-card px-1 py-0.5 text-xs"
          >
            {DEAL_STAGES.map((s) => (
              <option key={s} value={s}>
                {STAGE_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
      )}
    </article>
  );
}
