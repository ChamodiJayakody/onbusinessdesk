/**
 * Each project has a colour; its client takes it, and its tasks, invoices, quotes, payments and
 * money records show it as a small strip so the project is easy to spot. Eight mid-tone colours
 * that stay apart from each other (and from the red used for "late").
 */
export const PROJECT_COLORS = [
  { hex: "#2563eb", name: "Blue" },
  { hex: "#7c3aed", name: "Violet" },
  { hex: "#db2777", name: "Pink" },
  { hex: "#ea580c", name: "Orange" },
  { hex: "#16a34a", name: "Green" },
  { hex: "#0d9488", name: "Teal" },
  { hex: "#ca8a04", name: "Amber" },
  { hex: "#475569", name: "Slate" },
] as const;

export const isProjectColor = (v: unknown): v is string =>
  typeof v === "string" && /^#[0-9a-f]{6}$/.test(v);

/** The colour for a business's next project: the palette colour used least so far. */
export function nextProjectColor(used: (string | null)[]): string {
  const counts = new Map<string, number>(PROJECT_COLORS.map((c) => [c.hex, 0]));
  for (const u of used) if (u && counts.has(u)) counts.set(u, counts.get(u)! + 1);
  let best: string = PROJECT_COLORS[0].hex;
  for (const c of PROJECT_COLORS) if (counts.get(c.hex)! < counts.get(best)!) best = c.hex;
  return best;
}
