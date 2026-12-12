"use client";

import type { ProjectSummary } from "@obd/application";
import { Check, Pencil, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { updateProjectRowAction } from "@/app/dashboard/projects/actions";
import { ClientLink } from "@/components/clients/client-link";
import { cn } from "@/lib/utils";
import { ColorStrip } from "./color-strip";

const STATUSES = [
  ["active", "Active"],
  ["on_hold", "On hold"],
  ["completed", "Completed"],
] as const;

const field =
  "h-8 rounded-md border border-input bg-card px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

/**
 * One row of the projects table. The status changes straight from the row; the pencil turns the
 * name and dates into fields so they can be changed without opening the project.
 */
export function ProjectRow({
  p,
  back,
  statusPill,
  progress,
  due,
}: {
  p: ProjectSummary;
  back: string;
  statusPill: React.ReactNode;
  progress: React.ReactNode;
  due: React.ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const statusForm = useRef<HTMLFormElement>(null);
  const formId = `project-row-${p.id}`;

  if (editing)
    return (
      <tr className="bg-primary/5">
        <td data-col="name" className="px-4 py-2">
          <form id={formId} action={updateProjectRowAction}>
            <input type="hidden" name="id" value={p.id} />
            <input type="hidden" name="back" value={back} />
          </form>
          <input
            form={formId}
            name="name"
            defaultValue={p.name}
            aria-label="Project name"
            required
            minLength={2}
            maxLength={120}
            className={cn(field, "w-full min-w-[180px]")}
            autoFocus
          />
        </td>
        <td data-col="client" className="px-4 py-2 text-muted-foreground">
          {p.clientName ?? "—"}
        </td>
        <td data-col="status" className="px-4 py-2">
          <select form={formId} name="status" defaultValue={p.status} className={field}>
            {STATUSES.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </td>
        <td data-col="progress" className="px-4 py-2">
          {progress}
        </td>
        <td data-col="people" className="px-4 py-2 tabular-nums">
          {p.memberCount}
        </td>
        <td data-col="start" className="px-4 py-2">
          <input
            form={formId}
            type="date"
            name="startDate"
            defaultValue={p.startDate ?? ""}
            aria-label="Start date"
            className={field}
          />
        </td>
        <td data-col="due" className="px-4 py-2">
          <input
            form={formId}
            type="date"
            name="dueDate"
            defaultValue={p.dueDate ?? ""}
            aria-label="Due date"
            className={field}
          />
        </td>
        <td className="px-2 py-2">
          <div className="flex gap-1">
            <button
              type="submit"
              form={formId}
              title="Save"
              aria-label="Save"
              className="flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground hover:bg-primary/90"
            >
              <Check className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              title="Cancel"
              aria-label="Cancel"
              className="flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        </td>
      </tr>
    );

  return (
    <tr className="group hover:bg-muted/40">
      <td data-col="name" className="relative px-4 py-2.5">
        <ColorStrip color={p.color} />
        <Link href={`/dashboard/projects/${p.id}`} className="font-semibold hover:underline">
          {p.name}
        </Link>
      </td>
      <td data-col="client" className="px-4 py-2.5 text-muted-foreground">
        {p.clientId && p.clientName ? <ClientLink id={p.clientId}>{p.clientName}</ClientLink> : "—"}
      </td>
      <td data-col="status" className="px-4 py-2.5">
        {p.canUpdate ? (
          <form ref={statusForm} action={updateProjectRowAction}>
            <input type="hidden" name="id" value={p.id} />
            <input type="hidden" name="back" value={back} />
            <select
              name="status"
              defaultValue={p.status}
              onChange={() => statusForm.current?.requestSubmit()}
              aria-label={`Status of ${p.name}`}
              className="h-7 cursor-pointer rounded-full border border-transparent bg-muted/70 px-2.5 text-xs font-semibold hover:border-input"
            >
              {STATUSES.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </form>
        ) : (
          statusPill
        )}
      </td>
      <td data-col="progress" className="px-4 py-2.5">
        {progress}
      </td>
      <td data-col="people" className="px-4 py-2.5 tabular-nums">
        {p.memberCount}
      </td>
      <td data-col="start" className="px-4 py-2.5 text-muted-foreground tabular-nums">
        {p.startDate ?? "—"}
      </td>
      <td data-col="due" className="px-4 py-2.5">
        {due}
      </td>
      <td className="px-2 py-2.5">
        {p.canUpdate && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            title="Change in this row"
            aria-label={`Change ${p.name} in this row`}
            className="flex size-8 items-center justify-center rounded-full text-muted-foreground opacity-60 group-hover:opacity-100 hover:bg-muted hover:text-foreground"
          >
            <Pencil className="size-3.5" aria-hidden />
          </button>
        )}
      </td>
    </tr>
  );
}
