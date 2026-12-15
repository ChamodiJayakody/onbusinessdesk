import { getMyCalendarLink } from "@obd/application";
import { cookies, headers } from "next/headers";
import { CopyButton } from "@/components/clients/inline-field";
import { Button } from "@/components/ui/button";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { makeCalendarLinkAction, removeCalendarLinkAction } from "./actions";

const when = (d: Date) =>
  d.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Colombo",
  });

/** The "Add to Google Calendar" window: make a private link, copy it, follow three steps. */
export async function CalendarLinkPanel() {
  const { actor, org } = await requireActiveOrg();
  const state = await getMyCalendarLink(getDb(), actor, org.id);
  const token = (await cookies()).get("obd_callink")?.value;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "onbusinessdesk.com";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const url = token ? `${proto}://${host}/api/calendar-feed/${token}.ics` : null;

  return (
    <div className="grid gap-4 text-sm">
      <p className="text-muted-foreground">
        Your meetings and visits, your tasks&apos; due dates and public holidays in {org.name}{" "}
        appear in your own Google Calendar, next to everything else.
      </p>

      {url ? (
        <div className="grid gap-2 rounded-xl border bg-[#fff8e6] p-4 dark:bg-[#3a2f12]">
          <p className="font-semibold">
            Your private link. Copy it now: it won&apos;t be shown again.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="max-w-full rounded-md border bg-card px-3 py-1.5 text-xs break-all">
              {url}
            </code>
            <CopyButton value={url} label="Copy link" />
          </div>
          <p className="text-xs text-muted-foreground">
            Anyone with this link can see these dates, so keep it to yourself.
          </p>
        </div>
      ) : state.exists ? (
        <div className="grid gap-1 rounded-xl border p-4">
          <p className="font-semibold">You already have a link.</p>
          <p className="text-muted-foreground">
            Made {when(state.createdAt!)}
            {state.lastUsedAt
              ? `, last read by your calendar ${when(state.lastUsedAt)}.`
              : ", not read by a calendar yet."}{" "}
            It&apos;s only shown once. Lost it? Make a new one; the old one stops working.
          </p>
        </div>
      ) : null}

      <ol className="grid gap-2">
        {[
          url || state.exists ? null : "Press Make my link below, then Copy link.",
          "Open Google Calendar on a computer (calendar.google.com).",
          "On the left, next to Other calendars, press + then From URL.",
          "Paste the link, press Add calendar. Done: it stays up to date by itself.",
        ]
          .filter(Boolean)
          .map((step, i) => (
            <li key={i} className="flex gap-3">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-white">
                {i + 1}
              </span>
              <span className="pt-0.5">{step}</span>
            </li>
          ))}
      </ol>
      <p className="rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">
        Google reads the link again every few hours, so a change here can take up to a day to show
        there. It only shows dates; changes are made here. The same link works in Apple Calendar and
        Outlook (&ldquo;subscribe to a calendar&rdquo;).
      </p>

      <div className="flex flex-wrap gap-2">
        <form action={makeCalendarLinkAction}>
          <Button type="submit" size="sm" variant={state.exists ? "outline" : "default"}>
            {state.exists ? "Make a new link" : "Make my link"}
          </Button>
        </form>
        {state.exists && (
          <form action={removeCalendarLinkAction}>
            <Button type="submit" size="sm" variant="ghost" className="text-destructive">
              Turn my link off
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
