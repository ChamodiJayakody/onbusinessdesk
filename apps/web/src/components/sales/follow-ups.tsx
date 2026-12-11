import type { FollowUp } from "@obd/application";
import { FOLLOW_UP_KIND_LABELS, FOLLOW_UP_KINDS, type FollowUpKind } from "@obd/domain";
import {
  CalendarClock,
  Mail,
  MapPin,
  MessageSquare,
  PhoneCall,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import {
  createFollowUpAction,
  deleteFollowUpAction,
  setFollowUpDoneAction,
} from "@/app/dashboard/follow-ups/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fieldClass, selectClass } from "@/lib/labels";
import { cn } from "@/lib/utils";

const KIND_ICONS: Record<FollowUpKind, LucideIcon> = {
  call: PhoneCall,
  meeting: CalendarClock,
  email: Mail,
  visit: MapPin,
  other: MessageSquare,
};

/** "Today", "Tomorrow", "2 days late", "Mon 14 Dec". */
function dueText(f: FollowUp, today: string) {
  const days = Math.round(
    (Date.parse(`${f.dueDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
  );
  const day =
    days === 0
      ? "Today"
      : days === 1
        ? "Tomorrow"
        : days === -1
          ? "Yesterday"
          : days < 0
            ? `${-days} days late`
            : new Date(`${f.dueDate}T00:00:00Z`).toLocaleDateString("en-GB", {
                weekday: "short",
                day: "numeric",
                month: "short",
                timeZone: "UTC",
              });
  return f.dueTime ? `${day}, ${f.dueTime}` : day;
}

/** One follow-up: a round tick box, what to do, when, and what it is about. */
export function FollowUpRow({
  f,
  today,
  back,
  showLinks = true,
}: {
  f: FollowUp;
  today: string;
  back: string;
  showLinks?: boolean;
}) {
  const Icon = KIND_ICONS[f.kind];
  const done = f.state === "done";
  return (
    <li className="flex items-start gap-3 py-3">
      {f.canEdit ? (
        <form action={setFollowUpDoneAction}>
          <input type="hidden" name="id" value={f.id} />
          <input type="hidden" name="done" value={done ? "0" : "1"} />
          <input type="hidden" name="back" value={back} />
          <button
            type="submit"
            aria-label={done ? `Mark "${f.title}" not done` : `Mark "${f.title}" done`}
            title={done ? "Mark not done" : "Mark done"}
            className={cn(
              "group mt-0.5 flex size-[22px] shrink-0 items-center justify-center rounded-full border-[1.5px] transition",
              done
                ? "border-[#1d7a52] bg-[#1d7a52] text-white"
                : "border-[#cdd2de] text-[#1d7a52] hover:border-[#1d7a52] hover:bg-[#e7f6ef]",
            )}
          >
            <svg
              viewBox="0 0 12 12"
              className={cn("size-3", !done && "opacity-0 group-hover:opacity-100")}
              aria-hidden
            >
              <path d="M2.5 6.2 5 8.5l4.5-5" fill="none" stroke="currentColor" strokeWidth="1.8" />
            </svg>
          </button>
        </form>
      ) : (
        <span
          className="mt-0.5 size-[22px] shrink-0 rounded-full border-[1.5px] border-dashed border-[#cdd2de]"
          aria-hidden
        />
      )}
      <div className="grid min-w-0 flex-1 gap-0.5">
        <span
          className={cn(
            "flex items-center gap-2 text-sm font-semibold",
            done && "text-muted-foreground line-through",
          )}
        >
          <Icon
            className="size-3.5 shrink-0 text-muted-foreground"
            aria-label={FOLLOW_UP_KIND_LABELS[f.kind]}
          />
          <span className="truncate">{f.title}</span>
        </span>
        <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
          {showLinks && f.deal && (
            <Link
              href={`/dashboard/sales/${f.deal.id}`}
              className="hover:text-foreground hover:underline"
            >
              {f.deal.title}
            </Link>
          )}
          {showLinks && f.contact && (
            <Link
              href={`/dashboard/clients/${f.contact.id}`}
              className="hover:text-foreground hover:underline"
            >
              {f.contact.name}
            </Link>
          )}
          <span>{f.assignee.name}</span>
        </span>
        {f.notes && <span className="text-xs text-muted-foreground">{f.notes}</span>}
      </div>
      <span
        className={cn(
          "shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap",
          f.state === "overdue"
            ? "bg-[#ffe9ea] text-[#c4272d]"
            : f.state === "today"
              ? "bg-[#fff3d6] text-[#8a4b05]"
              : "bg-muted text-muted-foreground",
        )}
      >
        {done ? "Done" : dueText(f, today)}
      </span>
      {f.canEdit && (
        <form action={deleteFollowUpAction}>
          <input type="hidden" name="id" value={f.id} />
          <input type="hidden" name="back" value={back} />
          <button
            type="submit"
            aria-label={`Remove "${f.title}"`}
            title="Remove"
            className="mt-0.5 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <Trash2 className="size-3.5" aria-hidden />
          </button>
        </form>
      )}
    </li>
  );
}

/** Adding a follow-up. On a deal's or client's page the link is fixed and its list is hidden. */
export function FollowUpForm({
  today,
  back,
  done,
  people,
  deals = [],
  contacts = [],
  dealId,
  contactId,
  meId,
}: {
  today: string;
  back: string;
  /** Where to go once saved, when that isn't `back` (a form in its own tab). */
  done?: string;
  people: { userId: string; name: string }[];
  deals?: { id: string; title: string }[];
  contacts?: { id: string; name: string }[];
  dealId?: string;
  contactId?: string;
  meId: string;
}) {
  return (
    <form action={createFollowUpAction} className="grid gap-3">
      <input type="hidden" name="back" value={back} />
      {done && <input type="hidden" name="done" value={done} />}
      {dealId && <input type="hidden" name="dealId" value={dealId} />}
      {contactId && <input type="hidden" name="contactId" value={contactId} />}
      <div className="grid gap-1.5">
        <Label htmlFor="fu-title">What to do</Label>
        <Input
          id="fu-title"
          name="title"
          required
          maxLength={200}
          placeholder="Call about the proposal"
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="fu-kind">Kind</Label>
          <select id="fu-kind" name="kind" defaultValue="call" className={selectClass}>
            {FOLLOW_UP_KINDS.map((k) => (
              <option key={k} value={k}>
                {FOLLOW_UP_KIND_LABELS[k]}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="fu-who">Who</Label>
          <select id="fu-who" name="assigneeId" defaultValue={meId} className={selectClass}>
            {people.map((p) => (
              <option key={p.userId} value={p.userId}>
                {p.userId === meId ? `${p.name} (me)` : p.name}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="fu-day">Day</Label>
          <Input id="fu-day" name="dueDate" type="date" required defaultValue={today} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="fu-time">Time (optional)</Label>
          <Input id="fu-time" name="dueTime" type="time" />
        </div>
      </div>
      {!dealId && !contactId && deals.length > 0 && (
        <div className="grid gap-1.5">
          <Label htmlFor="fu-deal">Deal (optional)</Label>
          <select id="fu-deal" name="dealId" defaultValue="" className={selectClass}>
            <option value="">No deal</option>
            {deals.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
        </div>
      )}
      {!dealId && !contactId && contacts.length > 0 && (
        <div className="grid gap-1.5">
          <Label htmlFor="fu-client">Client (optional)</Label>
          <select id="fu-client" name="contactId" defaultValue="" className={selectClass}>
            <option value="">No client, or the deal&apos;s client</option>
            {contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor="fu-notes">Notes (optional)</Label>
        <textarea
          id="fu-notes"
          name="notes"
          rows={2}
          maxLength={1000}
          className={cn(fieldClass, "py-2")}
        />
      </div>
      <Button type="submit" className="w-fit">
        Add follow-up
      </Button>
    </form>
  );
}
