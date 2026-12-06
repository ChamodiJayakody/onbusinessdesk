"use client";

import type { RunningTimer } from "@obd/application";
import { clock, taskKey } from "@obd/domain";
import { Square } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { stopTimerAction } from "@/app/dashboard/time/actions";

/** The running timer, floating in the bottom-right corner of every page, ticking each second. */
export function RunningTimerPill({ timer }: { timer: RunningTimer }) {
  const pathname = usePathname();
  const started = new Date(timer.startedAt).getTime();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  const label = timer.taskNumber
    ? `${taskKey(timer.taskNumber)} ${timer.taskTitle}`
    : timer.projectName;
  return (
    <div className="fixed right-4 bottom-4 z-30 flex max-w-[min(90vw,24rem)] items-center gap-1 rounded-full bg-card py-1.5 pr-1.5 pl-3.5 text-sm shadow-[0_8px_28px_rgb(17_24_39/0.28)] ring-1 ring-border md:right-6 md:bottom-6 print:hidden">
      <span aria-hidden className="size-2 shrink-0 animate-pulse rounded-full bg-[#16a34a]" />
      <span className="font-mono font-semibold tabular-nums" aria-label="Time running">
        {now === null ? "—" : clock((now - started) / 1000)}
      </span>
      {timer.taskId ? (
        <Link
          href={`/dashboard/tasks/${timer.taskId}`}
          className="truncate px-1 text-muted-foreground hover:text-foreground hover:underline"
          title={label}
        >
          {label}
        </Link>
      ) : (
        <span className="truncate px-1 text-muted-foreground">{label}</span>
      )}
      <form action={stopTimerAction}>
        <input type="hidden" name="back" value={pathname} />
        <button
          type="submit"
          className="flex size-7 items-center justify-center rounded-full bg-destructive text-white transition hover:opacity-90 active:scale-95"
          aria-label="Stop timer"
          title="Stop timer"
        >
          <Square className="size-3 fill-current" aria-hidden />
        </button>
      </form>
    </div>
  );
}
