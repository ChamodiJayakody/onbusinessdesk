/**
 * Subscription plans (Blueprint §7.1). These are PROPOSED planning numbers, not approved prices:
 * the blueprint says to test them with pilot customers first. Change them here only.
 * Prices are whole LKR cents as strings (same format as Money), per month.
 */

const GB = 1024 * 1024 * 1024;

export type PlanKey = "starter" | "growth" | "business";

export type Plan = {
  key: PlanKey;
  name: string;
  /** Monthly price, e.g. "990.00" */
  monthlyPrice: string;
  seats: number;
  aiCredits: number;
  storageBytes: number;
  /** One line for the plan card. */
  tagline: string;
};

export const PLAN_CURRENCY = "LKR";

export const PLANS: readonly Plan[] = [
  {
    key: "starter",
    name: "Starter",
    monthlyPrice: "990.00",
    seats: 3,
    aiCredits: 500,
    storageBytes: 1 * GB,
    tagline: "For a founder and a small team getting organised.",
  },
  {
    key: "growth",
    name: "Growth",
    monthlyPrice: "2990.00",
    seats: 10,
    aiCredits: 2000,
    storageBytes: 5 * GB,
    tagline: "For growing teams running several projects.",
  },
  {
    key: "business",
    name: "Business",
    monthlyPrice: "6990.00",
    seats: 25,
    aiCredits: 5000,
    storageBytes: 20 * GB,
    tagline: "For established businesses with more people and data.",
  },
];

/** Add-ons (Blueprint §7.2), also proposed. */
export const EXTRA_SEAT_MONTHLY_PRICE = "450.00";
export const AI_CREDIT_PACKS = [500, 2000, 5000] as const;

/** The plan for a stored plan key; unknown keys fall back to Starter. */
export function planFor(key: string): Plan {
  return PLANS.find((p) => p.key === key) ?? PLANS[0]!;
}
