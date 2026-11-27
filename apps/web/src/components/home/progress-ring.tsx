/** Today's progress as a ring: done / (done + still due). Shows "—" when there's nothing for today. */
export function ProgressRing({ done, total }: { done: number; total: number }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-white/15">
      <div
        role="img"
        aria-label={total ? `${done} of ${total} of today's tasks done` : "No tasks due today"}
        className="flex size-10 items-center justify-center rounded-full"
        style={{
          background: `conic-gradient(#ffffff 0 ${pct}%, rgb(255 255 255 / 0.25) ${pct}% 100%)`,
        }}
      >
        <span className="flex size-8 items-center justify-center rounded-full bg-[#5050f0] text-[11px] font-bold">
          {total ? `${done}/${total}` : "—"}
        </span>
      </div>
    </div>
  );
}
