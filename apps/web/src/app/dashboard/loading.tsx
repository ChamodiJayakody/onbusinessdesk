/**
 * Shown straight away while the next page loads, so every click on a link gets an answer at once.
 * (The sidebar stays; only the page area shows this.)
 */
export default function Loading() {
  return (
    <div role="status" aria-label="Loading" className="grid w-full animate-pulse gap-4">
      <div className="grid gap-2">
        <div className="h-3 w-24 rounded bg-muted" />
        <div className="h-7 w-56 rounded bg-muted" />
      </div>
      <div className="flex gap-3 border-b pb-2">
        <div className="h-5 w-24 rounded bg-muted" />
        <div className="h-5 w-20 rounded bg-muted" />
        <div className="h-5 w-20 rounded bg-muted" />
      </div>
      <div className="grid gap-2 rounded-lg border bg-card p-4">
        {Array.from({ length: 7 }, (_, i) => (
          <div key={i} className="h-9 rounded bg-muted/70" />
        ))}
      </div>
      <span className="sr-only">Loading…</span>
    </div>
  );
}
