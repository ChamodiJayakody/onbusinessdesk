import type { TaskTime } from "@obd/application";
import { Play, Square } from "lucide-react";
import { startTimerAction, stopTimerAction } from "@/app/dashboard/time/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LogTimeForm, SpentBar, TimeEntryList } from "./time-bits";

/** The Time card on a task page: total vs estimate, start/stop timer, log time, entries. */
export function TaskTimeCard({ taskId, time }: { taskId: string; time: TaskTime }) {
  const back = `/dashboard/tasks/${taskId}?tab=time`;
  return (
    <Card id="time">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <CardTitle>Time</CardTitle>
        {time.canLog &&
          (time.myTimerRunning ? (
            <form action={stopTimerAction}>
              <input type="hidden" name="back" value={back} />
              <Button type="submit" size="sm" variant="destructive">
                <Square className="size-3.5 fill-current" aria-hidden /> Stop timer
              </Button>
            </form>
          ) : (
            <form action={startTimerAction}>
              <input type="hidden" name="taskId" value={taskId} />
              <input type="hidden" name="back" value={back} />
              <Button type="submit" size="sm">
                <Play className="size-3.5 fill-current" aria-hidden /> Start timer
              </Button>
            </form>
          ))}
      </CardHeader>
      <CardContent className="grid gap-4">
        <SpentBar spent={time.totalMinutes} estimate={time.estimateMinutes} />
        {time.canLog && (
          <details className="rounded-lg border p-3">
            <summary className="cursor-pointer text-sm font-semibold">
              Log time you didn&apos;t track
            </summary>
            <div className="mt-3">
              <LogTimeForm
                back={back}
                today={time.today}
                taskId={taskId}
                showBillable={time.hourly}
              />
            </div>
          </details>
        )}
        <TimeEntryList
          entries={time.entries}
          back={back}
          today={time.today}
          showTask={false}
          showBillable={time.hourly}
        />
      </CardContent>
    </Card>
  );
}
