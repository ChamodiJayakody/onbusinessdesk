/**
 * The sales pipeline: stages a deal moves through, how likely each stage is to end in a sale,
 * and the order of cards within a column. Pure functions; no database.
 */

export const DEAL_STAGES = ["lead", "contacted", "proposal", "negotiation", "won", "lost"] as const;
export type DealStage = (typeof DEAL_STAGES)[number];
export const OPEN_STAGES = ["lead", "contacted", "proposal", "negotiation"] as const;

export const STAGE_LABELS: Record<DealStage, string> = {
  lead: "New lead",
  contacted: "Contacted",
  proposal: "Proposal sent",
  negotiation: "Negotiating",
  won: "Won",
  lost: "Lost",
};

/** Rough chance (%) that a deal at this stage turns into a sale. */
export const STAGE_CHANCE: Record<DealStage, number> = {
  lead: 10,
  contacted: 25,
  proposal: 50,
  negotiation: 75,
  won: 100,
  lost: 0,
};

export const DEAL_SOURCES = [
  "referral",
  "website",
  "walk_in",
  "phone",
  "social",
  "repeat",
  "other",
] as const;
export type DealSource = (typeof DEAL_SOURCES)[number];
export const SOURCE_LABELS: Record<DealSource, string> = {
  referral: "Referral",
  website: "Website",
  walk_in: "Walk-in",
  phone: "Phone call",
  social: "Social media",
  repeat: "Existing client",
  other: "Other",
};

export const isDealStage = (v: unknown): v is DealStage =>
  typeof v === "string" && (DEAL_STAGES as readonly string[]).includes(v);
export const isOpenStage = (s: DealStage) => s !== "won" && s !== "lost";

/** What open deals are "worth" allowing for their chances: 100,000 at Proposal → 50,000. */
export function weightedValue(deals: { stage: DealStage; valueMinor: bigint }[]): bigint {
  return deals.reduce((sum, d) => sum + (d.valueMinor * BigInt(STAGE_CHANCE[d.stage])) / 100n, 0n);
}

/** Of the deals closed, the share won (%), or null with nothing closed yet. */
export function winRate(won: number, lost: number): number | null {
  return won + lost === 0 ? null : Math.round((won / (won + lost)) * 100);
}

/**
 * A position between two neighbours, for dropping a card between them (null = column end).
 * Positions are numbers; dropping between 1 and 2 gives 1.5, so other cards never move.
 */
export function positionBetween(before: number | null, after: number | null): number {
  if (before === null && after === null) return 1;
  if (before === null) return after! - 1;
  if (after === null) return before + 1;
  return (before + after) / 2;
}
