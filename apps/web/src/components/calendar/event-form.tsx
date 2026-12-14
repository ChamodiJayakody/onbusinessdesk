"use client";

import type { EventDetail, EventFormOptions } from "@obd/application";
import { useState } from "react";
import { createEventAction, updateEventAction } from "@/app/dashboard/calendar/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fieldClass, selectClass } from "@/lib/labels";
import { Avatar } from "@/components/profile/avatar";
import { cn } from "@/lib/utils";

/** Add or change an event. "All day" swaps the times for a last day. */
export function EventForm({
  options,
  event,
  date,
  meId,
}: {
  options: EventFormOptions;
  event?: EventDetail;
  /** For a new event: the day it starts on. */
  date?: string;
  meId: string;
}) {
  const [allDay, setAllDay] = useState(event?.allDay ?? false);
  const [attendees, setAttendees] = useState<string[]>(
    event?.attendees.map((a) => a.userId) ?? [meId],
  );
  const start = event?.startDate ?? date ?? options.today;
  const toggle = (id: string) =>
    setAttendees((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));

  return (
    <form action={event ? updateEventAction : createEventAction} className="grid gap-5">
      {event && <input type="hidden" name="id" value={event.id} />}
      <div className="grid gap-2">
        <Label htmlFor="title">Title</Label>
        <Input
          id="title"
          name="title"
          required
          minLength={2}
          maxLength={200}
          defaultValue={event?.title}
          placeholder="e.g. Site visit with Acme"
        />
      </div>

      <div className="grid gap-3 rounded-lg border p-3">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            name="allDay"
            checked={allDay}
            onChange={(e) => setAllDay(e.target.checked)}
            className="size-4 accent-primary"
          />
          All day
        </label>
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="grid gap-1.5">
            <Label htmlFor="startDate">{allDay ? "First day" : "Date"}</Label>
            <Input id="startDate" name="startDate" type="date" required defaultValue={start} />
          </div>
          {!allDay && (
            <>
              <div className="grid gap-1.5">
                <Label htmlFor="startTime">Starts</Label>
                <Input
                  id="startTime"
                  name="startTime"
                  type="time"
                  required
                  defaultValue={event?.startTime ?? "09:00"}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="endTime">Ends</Label>
                <Input
                  id="endTime"
                  name="endTime"
                  type="time"
                  defaultValue={event?.endTime ?? "10:00"}
                />
              </div>
            </>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="endDate">{allDay ? "Last day" : "Ends on (optional)"}</Label>
            <Input
              id="endDate"
              name="endDate"
              type="date"
              defaultValue={event && event.endDate !== event.startDate ? event.endDate : ""}
            />
          </div>
        </div>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="location">Place or meeting link (optional)</Label>
        <Input
          id="location"
          name="location"
          maxLength={300}
          defaultValue={event?.location ?? ""}
          placeholder="e.g. Acme office, Colombo 3  ·  https://meet.google.com/…"
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="description">Notes (optional)</Label>
        <textarea
          id="description"
          name="description"
          rows={3}
          maxLength={4000}
          defaultValue={event?.description ?? ""}
          className={cn(fieldClass, "py-2")}
        />
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">Who&apos;s coming</legend>
        <div className="flex flex-wrap gap-2">
          {options.people.map((p) => (
            <label
              key={p.userId}
              className={cn(
                "flex h-10 cursor-pointer items-center gap-2 rounded-full border py-1 pr-3 pl-1.5 text-sm has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50",
                attendees.includes(p.userId)
                  ? "border-primary bg-secondary font-semibold ring-2 ring-primary/20"
                  : "bg-card hover:bg-muted/60",
              )}
            >
              <input
                type="checkbox"
                name="attendeeIds"
                value={p.userId}
                checked={attendees.includes(p.userId)}
                onChange={() => toggle(p.userId)}
                className="sr-only"
              />
              <Avatar name={p.name} userId={p.userId} className="size-7 text-[10px]" />
              {p.name}
              {p.userId === meId && <span className="text-muted-foreground">(you)</span>}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="grid gap-1.5">
          <Label htmlFor="visibility">Who can see it</Label>
          <select
            id="visibility"
            name="visibility"
            defaultValue={event?.visibility ?? "everyone"}
            className={selectClass}
          >
            <option value="everyone">Everyone in the business</option>
            <option value="invited">Only the people invited</option>
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="projectId">Project (optional)</Label>
          <select
            id="projectId"
            name="projectId"
            defaultValue={event?.project?.id ?? ""}
            className={selectClass}
          >
            <option value="">None</option>
            {options.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        {options.clients.length === 0 && event?.contact && (
          <input type="hidden" name="contactId" value={event.contact.id} />
        )}
        {options.clients.length > 0 && (
          <div className="grid gap-1.5">
            <Label htmlFor="contactId">Client (optional)</Label>
            <select
              id="contactId"
              name="contactId"
              defaultValue={event?.contact?.id ?? ""}
              className={selectClass}
            >
              <option value="">None</option>
              {options.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="flex gap-2 border-t pt-4">
        <Button type="submit">{event ? "Save changes" : "Add event"}</Button>
      </div>
    </form>
  );
}
