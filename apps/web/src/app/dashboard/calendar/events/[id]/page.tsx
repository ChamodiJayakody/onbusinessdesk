import { AppError, eventFormOptions, getEvent } from "@obd/application";
import { CalendarPlus, Clock, Link2, MapPin, Pencil, UsersRound } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteEventAction } from "@/app/dashboard/calendar/actions";
import { EventForm } from "@/components/calendar/event-form";
import { FormError } from "@/components/form-error";
import { BackLink, PageHeader } from "@/components/page-header";
import { Notice } from "@/components/time/time-bits";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

const longDay = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

export default async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edit?: string; error?: string; message?: string }>;
}) {
  const { actor, org } = await requireActiveOrg();
  const { id } = await params;
  const { edit, error, message } = await searchParams;
  const db = getDb();
  const [event, options] = await Promise.all([
    getEvent(db, actor, org.id, id),
    eventFormOptions(db, actor, org.id),
  ]).catch((e) => {
    if (e instanceof AppError) notFound();
    throw e;
  });
  const oneDay = event.startDate === event.endDate;
  const when = event.allDay
    ? oneDay
      ? `${longDay(event.startDate)} · all day`
      : `${longDay(event.startDate)} – ${longDay(event.endDate)}`
    : oneDay
      ? `${longDay(event.startDate)} · ${event.startTime} – ${event.endTime}`
      : `${longDay(event.startDate)} ${event.startTime} – ${longDay(event.endDate)} ${event.endTime}`;
  const isLink = event.location && /^https?:\/\//i.test(event.location);

  return (
    <div className="grid w-full max-w-3xl gap-4">
      <BackLink
        href={`/dashboard/calendar?month=${event.startDate.slice(0, 7)}`}
        current={event.title}
      >
        Calendar
      </BackLink>
      <PageHeader eyebrow="Event" title={event.title} />
      <FormError message={error} />
      <Notice message={message} />

      <Card>
        <CardContent className="grid gap-3 pt-6 text-sm">
          <p className="flex items-start gap-2">
            <Clock className="mt-0.5 size-4 text-muted-foreground" aria-hidden /> {when}
          </p>
          {event.location && (
            <p className="flex items-start gap-2">
              {isLink ? (
                <>
                  <Link2 className="mt-0.5 size-4 text-muted-foreground" aria-hidden />
                  <a
                    href={event.location}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="break-all text-primary underline"
                  >
                    {event.location}
                  </a>
                </>
              ) : (
                <>
                  <MapPin className="mt-0.5 size-4 text-muted-foreground" aria-hidden />
                  {event.location}
                </>
              )}
            </p>
          )}
          {event.attendees.length > 0 && (
            <p className="flex items-start gap-2">
              <UsersRound className="mt-0.5 size-4 text-muted-foreground" aria-hidden />
              {event.attendees.map((a) => a.name).join(", ")}
            </p>
          )}
          {(event.project || event.contact) && (
            <p className="text-muted-foreground">
              {event.project && (
                <>
                  Project:{" "}
                  <Link href={`/dashboard/projects/${event.project.id}`} className="underline">
                    {event.project.name}
                  </Link>
                </>
              )}
              {event.project && event.contact && " · "}
              {event.contact && <>Client: {event.contact.name}</>}
            </p>
          )}
          {event.description && <p className="whitespace-pre-wrap">{event.description}</p>}
          <p className="text-xs text-muted-foreground">
            {event.visibility === "invited"
              ? "Only the people invited can see this."
              : "Everyone in the business can see this."}
            {event.createdBy && ` Added by ${event.createdBy.name}.`}
          </p>
          <div className="flex flex-wrap gap-2 border-t pt-3">
            {event.canEdit && edit !== "1" && (
              <Button asChild size="sm">
                <Link href={`/dashboard/calendar/events/${event.id}?edit=1`}>
                  <Pencil className="size-4" aria-hidden /> Edit event
                </Link>
              </Button>
            )}
            <Button asChild size="sm" variant="outline">
              <a href={`/dashboard/calendar/events/${event.id}/ics`}>
                <CalendarPlus className="size-4" aria-hidden /> Add to my calendar (.ics)
              </a>
            </Button>
          </div>
        </CardContent>
      </Card>

      {event.canEdit && edit === "1" && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle>Change event</CardTitle>
            <Button asChild variant="ghost" size="sm">
              <Link href={`/dashboard/calendar/events/${event.id}`}>Cancel</Link>
            </Button>
          </CardHeader>
          <CardContent>
            <EventForm options={options} event={event} meId={actor.userId} />
            <form action={deleteEventAction} className="mt-4 border-t pt-4">
              <input type="hidden" name="id" value={event.id} />
              <Button type="submit" size="sm" variant="outline">
                Delete event
              </Button>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
