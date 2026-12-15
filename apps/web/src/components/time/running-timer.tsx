"use client";

import type { RunningTimer } from "@obd/application";
import { clock, taskKey } from "@obd/domain";
import { Square } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { stopTimerAction } from "@/app/dashboard/time/actions";
import { cn } from "@/lib/utils";

/**
 * The running timer, ticking each second. On computers it sits in the top bar (its handle pulses
 * green while it runs); on phones it is a pill at the bottom left.
 */
export function RunningTimerPill({
  timer,
  inBar = false,
}: {
  timer: RunningTimer;
  /** Computers: inside the top bar. Without it: the phone pill (bottom left). */
  inBar?: boolean;
}) {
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
  const time = now === null ? "—" : clock((now - started) / 1000);
  const href = timer.taskId ? `/dashboard/tasks/${timer.taskId}#time` : "/dashboard/time";
  const hint = `Timer running: ${label}`;

  const stop = (className: string) => (
    <form action={stopTimerAction}>
      <input type="hidden" name="back" value={pathname} />
      <button
        type="submit"
        className={cn(
          "flex items-center justify-center rounded-full bg-destructive text-white transition hover:opacity-90 active:scale-95",
          className,
        )}
        aria-label="Stop timer"
        title="Stop timer"
      >
        <Square className="size-3 fill-current" aria-hidden />
      </button>
    </form>
  );

  if (inBar)
    return (
      <div
        className="flex items-center gap-1.5 rounded-xl bg-[#e9f8ef] py-1 pr-1 pl-2.5 text-sm dark:bg-[#12301f]"
        title={hint}
      >
        <span aria-hidden className="size-2 shrink-0 animate-pulse rounded-full bg-[#16a34a]" />
        <Link
          href={href}
          className="font-mono text-[13px] font-semibold tabular-nums hover:underline"
          aria-label={`${hint}. ${time}. Open the task`}
        >
          {time}
        </Link>
        {stop("size-7 shrink-0")}
      </div>
    );

  return (
    <>
      {/* phones: a pill at the bottom left */}
      <div
        className="fixed bottom-4 left-4 z-30 flex max-w-[calc(100vw-7rem)] items-center gap-1 rounded-full bg-card py-1 pr-1 pl-3 text-sm shadow-[0_8px_28px_rgb(17_24_39/0.28)] ring-1 ring-border md:hidden print:hidden"
        title={hint}
      >
        <span aria-hidden className="size-2 shrink-0 animate-pulse rounded-full bg-[#16a34a]" />
        <Link href={href} className="flex min-w-0 items-center gap-1.5 px-1">
          <span className="font-mono font-semibold tabular-nums">{time}</span>
          <span className="truncate text-muted-foreground">{label}</span>
        </Link>
        {stop("size-7 shrink-0")}
      </div>
    </>
  );
}
