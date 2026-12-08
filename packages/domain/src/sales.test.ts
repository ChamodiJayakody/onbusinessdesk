import { describe, expect, it } from "vitest";
import { isDealStage, positionBetween, weightedValue, winRate } from "./sales";

describe("sales pipeline rules", () => {
  it("weighs open deals by their chance", () => {
    expect(
      weightedValue([
        { stage: "proposal", valueMinor: 10_000_000n },
        { stage: "negotiation", valueMinor: 4_000_000n },
        { stage: "lead", valueMinor: 1_000_000n },
      ]),
    ).toBe(5_000_000n + 3_000_000n + 100_000n);
  });

  it("works out the win rate and card positions", () => {
    expect(winRate(3, 1)).toBe(75);
    expect(winRate(0, 0)).toBeNull();
    expect(positionBetween(null, null)).toBe(1);
    expect(positionBetween(null, 1)).toBe(0);
    expect(positionBetween(4, null)).toBe(5);
    expect(positionBetween(1, 2)).toBe(1.5);
    expect(isDealStage("won")).toBe(true);
    expect(isDealStage("closed")).toBe(false);
  });
});
