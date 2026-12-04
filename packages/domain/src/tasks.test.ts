import { describe, expect, it } from "vitest";
import { formatEstimate, parseEstimate, taskKey } from "./tasks";

describe("task estimates", () => {
  it("reads the ways people write time", () => {
    expect(parseEstimate("90")).toBe(90);
    expect(parseEstimate("1.5h")).toBe(90);
    expect(parseEstimate("2h 30m")).toBe(150);
    expect(parseEstimate("45m")).toBe(45);
    expect(parseEstimate("1:30")).toBe(90);
    expect(parseEstimate("3 hours")).toBe(180);
    expect(parseEstimate("")).toBeNull();
    expect(parseEstimate("soon")).toBeNaN();
  });
  it("shows estimates and task keys", () => {
    expect(formatEstimate(90)).toBe("1h 30m");
    expect(formatEstimate(120)).toBe("2h");
    expect(formatEstimate(45)).toBe("45m");
    expect(formatEstimate(null)).toBe("—");
    expect(taskKey(12)).toBe("T-12");
  });
});
