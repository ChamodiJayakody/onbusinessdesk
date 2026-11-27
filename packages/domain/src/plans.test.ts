import { describe, expect, it } from "vitest";
import { storageLimitFor } from "./files";
import { PLANS, planFor } from "./plans";

describe("plans", () => {
  it("has the three blueprint plans, cheapest first, each giving more than the last", () => {
    expect(PLANS.map((p) => p.key)).toEqual(["starter", "growth", "business"]);
    for (let i = 1; i < PLANS.length; i++) {
      const [a, b] = [PLANS[i - 1]!, PLANS[i]!];
      expect(Number(b.monthlyPrice)).toBeGreaterThan(Number(a.monthlyPrice));
      expect(b.seats).toBeGreaterThan(a.seats);
      expect(b.aiCredits).toBeGreaterThan(a.aiCredits);
      expect(b.storageBytes).toBeGreaterThan(a.storageBytes);
    }
  });

  it("falls back to Starter for an unknown plan key", () => {
    expect(planFor("growth").name).toBe("Growth");
    expect(planFor("nonsense").key).toBe("starter");
  });

  it("gives each plan its own storage limit", () => {
    expect(storageLimitFor("starter")).toBe(1024 ** 3);
    expect(storageLimitFor("business")).toBe(20 * 1024 ** 3);
  });
});
