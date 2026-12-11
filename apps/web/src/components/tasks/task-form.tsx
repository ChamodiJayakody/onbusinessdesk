"use client";

import type { Person, TaskProjectOption } from "@obd/application";
import { TASK_PRIORITIES, TASK_STATUSES, formatEstimate } from "@obd/domain";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TASK_PRIORITY_LABELS, TASK_STATUS_LABELS, fieldClass, selectClass } from "@/lib/labels";
import { cn } from "@/lib/utils";

export type TaskFormValues = {
  title: string;
  description: string | null;
  status: string;
  priority: string;
  tag: string | null;
  progress: number;
  estimateMinutes: number | null;
  dueDate: string | null;
  reporterId: string | null;
  assigneeIds: string[];
};

/**
 * Every field of a task. New tasks pick a project first; the people lists then show that
 * project's people (only they can be put on its tasks). The server checks everything again.
 */
export function TaskFields({
  projects,
  projectId: fixedProjectId,
  people: fixedPeople,
  otherPeople: fixedOthers,
  canAssign: fixedCanAssign,
  value,
  meId,
}: {
  /** New task: the projects to choose from. */
  projects?: TaskProjectOption[];
  /** Existing task: its project and people. */
  projectId?: string;
  people?: Person[];
  /** Others in the business who can be added to the project by assigning them. */
  otherPeople?: Person[];
  canAssign?: boolean;
  value?: TaskFormValues;
  meId: string;
}) {
  const [projectId, setProjectId] = useState(fixedProjectId ?? projects?.[0]?.id ?? "");
  const chosen = projects?.find((p) => p.id === projectId);
  const people = fixedPeople ?? chosen?.people ?? [];
  const others = fixedOthers ?? chosen?.otherPeople ?? [];
  const canAssign = fixedCanAssign ?? chosen?.canAssign ?? false;
  const [assignees, setAssignees] = useState<string[]>(value?.assigneeIds ?? []);
  const [progress, setProgress] = useState(value?.progress ?? 0);
  const [status, setStatus] = useState(value?.status ?? "todo");

  const toggle = (id: string) =>
    setAssignees((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  // without the assign permission, people may only add or remove themselves
  const mayToggle = (id: string) => canAssign || id === meId;

  const pill = (p: Person) => {
    const on = assignees.includes(p.userId);
    const allowed = mayToggle(p.userId);
    return (
      <label
        key={p.userId}
        className={cn(
          "flex h-9 items-center gap-2 rounded-full border px-3 text-sm",
          on ? "border-primary bg-secondary font-semibold" : "bg-card",
          allowed ? "cursor-pointer" : "opacity-60",
        )}
      >
        <input
          type="checkbox"
          className="size-3.5 accent-primary"
          checked={on}
          disabled={!allowed}
          onChange={() => toggle(p.userId)}
        />
        {p.name}
        {p.userId === meId && <span className="text-muted-foreground">(you)</span>}
      </label>
    );
  };

  return (
    <div className="grid gap-5">
      {projects && (
        <div className="grid gap-2 sm:max-w-sm">
          <Label htmlFor="projectId">Project</Label>
          <select
            id="projectId"
            name="projectId"
            value={projectId}
            onChange={(e) => {
              setProjectId(e.target.value);
              setAssignees([]);
            }}
            className={selectClass}
            required
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="grid gap-2">
        <Label htmlFor="title">Task</Label>
        <Input
          id="title"
          name="title"
          defaultValue={value?.title}
          required
          minLength={2}
          maxLength={200}
          placeholder="e.g. Build the login page"
        />
      </div>

      <div className="grid gap-2">
        <Label htmlFor="description">Description</Label>
        <textarea
          id="description"
          name="description"
          defaultValue={value?.description ?? ""}
          rows={8}
          maxLength={20000}
          placeholder="What needs doing, steps, links, what “done” looks like…"
          className={cn(fieldClass, "min-h-[160px] py-2 leading-relaxed")}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="grid gap-2">
          <Label htmlFor="status">Status</Label>
          <select
            id="status"
            name="status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              if (e.target.value === "done") setProgress(100);
            }}
            className={selectClass}
          >
            {TASK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {TASK_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="priority">Priority</Label>
          <select
            id="priority"
            name="priority"
            defaultValue={value?.priority ?? "medium"}
            className={selectClass}
          >
            {TASK_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {TASK_PRIORITY_LABELS[p]}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="tag">Tag</Label>
          <select id="tag" name="tag" defaultValue={value?.tag ?? ""} className={selectClass}>
            <option value="">None</option>
            <option value="dev">Dev</option>
            <option value="qa">QA</option>
          </select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="dueDate">Due date</Label>
          <Input id="dueDate" name="dueDate" type="date" defaultValue={value?.dueDate ?? ""} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="estimate">Estimated time</Label>
          <Input
            id="estimate"
            name="estimate"
            defaultValue={
              value?.estimateMinutes != null ? formatEstimate(value.estimateMinutes) : ""
            }
            placeholder="e.g. 2h 30m"
          />
        </div>
        <div className="grid gap-2 sm:col-span-1 lg:col-span-3">
          <Label htmlFor="progress">Progress: {progress}%</Label>
          <input
            id="progress"
            name="progress"
            type="range"
            min={0}
            max={100}
            step={5}
            value={progress}
            onChange={(e) => setProgress(Number(e.target.value))}
            className="h-10 w-full accent-primary"
          />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-sm font-medium">Assignees</legend>
          <p className="text-xs font-semibold text-muted-foreground">On this project</p>
          {people.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nobody is on this project yet.</p>
          ) : (
            <div className="flex flex-wrap gap-2">{people.map(pill)}</div>
          )}
          {others.length > 0 && (
            <>
              <p className="mt-2 text-xs font-semibold text-muted-foreground">
                Others in your team (picking someone adds them to this project)
              </p>
              <div className="flex flex-wrap gap-2">{others.map(pill)}</div>
            </>
          )}
          {assignees.map((id) => (
            <input key={id} type="hidden" name="assigneeIds" value={id} />
          ))}
          {!canAssign && (
            <p className="text-xs text-muted-foreground">You can add or remove yourself.</p>
          )}
        </fieldset>
        <div className="grid content-start gap-2">
          <Label htmlFor="reporterId">Reporter</Label>
          <select
            id="reporterId"
            name="reporterId"
            defaultValue={value?.reporterId ?? meId}
            className={selectClass}
          >
            {![...people, ...others].some((p) => p.userId === (value?.reporterId ?? meId)) && (
              <option value={value?.reporterId ?? meId}>
                {value ? "Current reporter" : "You"}
              </option>
            )}
            {[...people, ...others].map((p) => (
              <option key={p.userId} value={p.userId}>
                {p.name}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">Who asked for it and checks it is done.</p>
        </div>
      </div>
    </div>
  );
}
