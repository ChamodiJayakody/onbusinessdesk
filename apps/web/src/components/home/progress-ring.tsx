/** Today's progress as a ring: done / (done + still due). Shows "—" when there's nothing for today. */
export function ProgressRing({ done, total }: { done: number; total: number }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="flex size-[60px] shrink-0 items-center justify-center rounded-[18px] bg-white/15">
      <div
        role="img"
        aria-label={total ? `${done} of ${total} of today's tasks done` : "No tasks due today"}
        className="flex size-11 items-center justify-center rounded-full"
        style={{
          background: `conic-gradient(#ffffff 0 ${pct}%, rgb(255 255 255 / 0.25) ${pct}% 100%)`,
        }}
      >
        <span className="flex size-[34px] items-center justify-center rounded-full bg-[#5050f0] text-xs font-bold">
          {total ? `${done}/${total}` : "—"}
        </span>
      </div>
    </div>
  );
}
