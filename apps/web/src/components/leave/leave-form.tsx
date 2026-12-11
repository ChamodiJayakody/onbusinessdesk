"use client";

import {
  formatLeaveDays,
  isLimitedLeaveType,
  LEAVE_TYPE_LABELS,
  LEAVE_TYPES,
  leaveDatesProblem,
  leaveDays,
  type HalfDay,
  type LeaveType,
  type WorkWeek,
} from "@obd/domain";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fieldClass, selectClass } from "@/lib/labels";
import { cn } from "@/lib/utils";

/** Ask for leave. Shows how many working days it takes and what would be left, as you type. */
export function LeaveForm({
  action,
  today,
  workWeek,
  closedDays = [],
  left,
}: {
  action: (formData: FormData) => Promise<void>;
  today: string;
  workWeek: WorkWeek;
  /** Holidays the business closes on (YYYY-MM-DD), which don't use up leave. */
  closedDays?: string[];
  /** Days left this year for each limited kind (counting waiting requests). */
  left: Partial<Record<LeaveType, number>>;
}) {
  const [type, setType] = useState<LeaveType>("annual");
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);
  const [half, setHalf] = useState<"" | HalfDay>("");
  const oneDay = start === end;
  const r = {
    startDate: start,
    endDate: oneDay ? start : end,
    halfDay: oneDay && half ? half : null,
  };
  const closed = new Set(closedDays);
  const problem = start && end ? leaveDatesProblem(r, workWeek, closed) : null;
  const days = start && end && !problem ? leaveDays(r, workWeek, closed) : 0;
  const remaining = isLimitedLeaveType(type) ? left[type] : undefined;
  const over = remaining !== undefined && days > remaining;

  return (
    <form action={action} className="grid gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor="leave-type">Kind of leave</Label>
        <select
          id="leave-type"
          name="type"
          value={type}
          onChange={(e) => setType(e.target.value as LeaveType)}
          className={selectClass}
        >
          {LEAVE_TYPES.map((t) => (
            <option key={t} value={t}>
              {LEAVE_TYPE_LABELS[t]}
              {isLimitedLeaveType(t) && left[t] !== undefined ? ` (${left[t]} left)` : ""}
            </option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="leave-start">First day</Label>
          <Input
            id="leave-start"
            name="startDate"
            type="date"
            required
            value={start}
            onChange={(e) => {
              setStart(e.target.value);
              if (e.target.value > end) setEnd(e.target.value);
            }}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="leave-end">Last day</Label>
          <Input
            id="leave-end"
            name="endDate"
            type="date"
            required
            min={start}
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </div>
      </div>
      {oneDay && (
        <div className="grid gap-1.5">
          <Label htmlFor="leave-half">How long</Label>
          <select
            id="leave-half"
            name="halfDay"
            value={half}
            onChange={(e) => setHalf(e.target.value as "" | HalfDay)}
            className={selectClass}
          >
            <option value="">The whole day</option>
            <option value="am">Morning only</option>
            <option value="pm">Afternoon only</option>
          </select>
        </div>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor="leave-reason">Note (optional)</Label>
        <textarea
          id="leave-reason"
          name="reason"
          rows={2}
          maxLength={1000}
          className={cn(fieldClass, "py-2")}
          placeholder="Anything your manager should know"
        />
      </div>
      <p
        className={cn(
          "rounded-md px-3 py-2 text-sm",
          problem || over ? "bg-[#fdecec] text-[#b42318]" : "bg-muted text-muted-foreground",
        )}
        aria-live="polite"
      >
        {problem
          ? problem
          : over
            ? `That is ${formatLeaveDays(days)}, more than the ${formatLeaveDays(remaining!)} you have left.`
            : `That is ${formatLeaveDays(days)} of leave.`}
      </p>
      <Button type="submit" disabled={Boolean(problem) || over}>
        Ask for leave
      </Button>
    </form>
  );
}
