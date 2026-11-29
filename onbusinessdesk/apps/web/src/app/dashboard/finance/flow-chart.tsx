import type { MonthFlow } from "@obd/application";
import { formatMoney, monthLabel } from "@/lib/money";

/**
 * Money in vs money out for 6 months: paired bars on one axis, a legend, a hover title on
 * every bar and a table underneath for anyone who prefers numbers (or can't tell the colours).
 * Colours are slots 1 and 2 of the validated data-viz palette, stepped for dark mode.
 */
export function FlowChart({ trend, currency }: { trend: MonthFlow[]; currency: string }) {
  const values = trend.flatMap((m) => [Number(m.moneyIn), Number(m.moneyOut)]);
  const max = Math.max(...values, 1);
  // a non-zero amount always shows at least a 2px bar
  const bar = (v: string) => ({
    height: `${(Number(v) / max) * 100}%`,
    minHeight: Number(v) > 0 ? 2 : 0,
  });
  const short = (m: string) => monthLabel(m).slice(0, 3);

  return (
    <div className="flow-chart grid gap-3">
      <style>{`
        .flow-chart { --series-in: #257de0; --series-out: #f47230; }
        @media (prefers-color-scheme: dark) { .flow-chart { --series-in: #338ced; --series-out: #e76624; } }
      `}</style>
      <div className="flex gap-4 text-xs text-muted-foreground" aria-hidden>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-[var(--series-in)]" /> Money in
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-[var(--series-out)]" /> Money out
        </span>
      </div>
      <div className="flex h-40 items-end gap-3 border-b border-border" aria-hidden>
        {trend.map((m) => (
          <div key={m.month} className="flex h-full flex-1 items-end justify-center gap-0.5">
            <div
              title={`${monthLabel(m.month)} · in ${formatMoney(m.moneyIn, currency)}`}
              className="w-full max-w-6 rounded-t bg-[var(--series-in)] transition-opacity hover:opacity-80"
              style={bar(m.moneyIn)}
            />
            <div
              title={`${monthLabel(m.month)} · out ${formatMoney(m.moneyOut, currency)}`}
              className="w-full max-w-6 rounded-t bg-[var(--series-out)] transition-opacity hover:opacity-80"
              style={bar(m.moneyOut)}
            />
          </div>
        ))}
      </div>
      <div className="flex gap-3 text-xs text-muted-foreground" aria-hidden>
        {trend.map((m) => (
          <span key={m.month} className="flex-1 text-center">
            {short(m.month)}
          </span>
        ))}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground hover:underline">
          Show as a table
        </summary>
        <table className="mt-2 w-full text-sm">
          <caption className="sr-only">Money in and out per month</caption>
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="py-1 font-medium">Month</th>
              <th className="py-1 text-right font-medium">Money in</th>
              <th className="py-1 text-right font-medium">Money out</th>
            </tr>
          </thead>
          <tbody>
            {trend.map((m) => (
              <tr key={m.month}>
                <td className="py-1">{monthLabel(m.month)}</td>
                <td className="py-1 text-right tabular-nums">{formatMoney(m.moneyIn, currency)}</td>
                <td className="py-1 text-right tabular-nums">
                  {formatMoney(m.moneyOut, currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
