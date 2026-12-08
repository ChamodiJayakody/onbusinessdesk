/** Today's progress as a small ring in the business colour: done / (done + still due). */
export function ProgressRing({ done, total }: { done: number; total: number }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div
      role="img"
      aria-label={total ? `${done} of ${total} of today's tasks done` : "No tasks due today"}
      className="flex size-7 shrink-0 items-center justify-center rounded-full"
      style={{
        background: `conic-gradient(var(--brand) 0 ${pct}%, rgb(23 24 28 / 0.1) ${pct}% 100%)`,
      }}
    >
      <span className="size-[18px] rounded-full bg-white" />
    </div>
  );
}
