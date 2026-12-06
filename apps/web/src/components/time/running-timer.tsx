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
 * The running timer, ticking each second. On computers it is a small upright card in the empty
 * column under the profile photo (the page keeps that column free, so it never covers anything);
 * on phones it is a pill at the bottom left.
 */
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

  return (
    <>
      {/* computers: under the profile photo */}
      <div
        className="fixed top-[68px] right-4 z-20 hidden w-14 flex-col items-center gap-1.5 rounded-2xl bg-card px-1 py-2 shadow-[0_4px_14px_rgb(17_24_39/0.2)] ring-1 ring-border md:flex print:hidden"
        title={hint}
      >
        <span aria-hidden className="size-2 animate-pulse rounded-full bg-[#16a34a]" />
        <Link
          href={href}
          className="font-mono text-[11px] leading-none font-bold tabular-nums hover:underline"
          aria-label={`${hint}. ${time}. Open the task`}
        >
          {time}
        </Link>
        {stop("size-7")}
      </div>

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
