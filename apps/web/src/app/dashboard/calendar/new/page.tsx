import { eventFormOptions } from "@obd/application";
import { isIsoDate } from "@obd/domain";
import { notFound } from "next/navigation";
import { EventForm } from "@/components/calendar/event-form";
import { FormError } from "@/components/form-error";
import { BackLink, PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

export default async function NewEventPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; error?: string }>;
}) {
  const { actor, org } = await requireActiveOrg();
  const { date, error } = await searchParams;
  const options = await eventFormOptions(getDb(), actor, org.id);
  if (!options.canCreate) notFound();
  const day = date && isIsoDate(date) ? date : options.today;
  return (
    <div className="grid w-full max-w-3xl gap-4">
      <BackLink href={`/dashboard/calendar?month=${day.slice(0, 7)}`} current="New event">
        Calendar
      </BackLink>
      <PageHeader eyebrow="Calendar" title="New event" />
      <FormError message={error} />
      <Card>
        <CardContent className="pt-6">
          <EventForm options={options} date={day} meId={actor.userId} />
        </CardContent>
      </Card>
    </div>
  );
}
