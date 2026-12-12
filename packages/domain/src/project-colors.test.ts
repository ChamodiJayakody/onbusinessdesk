import { describe, expect, it } from "vitest";
import { isProjectColor, nextProjectColor, PROJECT_COLORS } from "./project-colors";

describe("project colours", () => {
  it("starts with the first colour and fills the palette before repeating", () => {
    expect(nextProjectColor([])).toBe(PROJECT_COLORS[0].hex);
    const used: string[] = [];
    for (let i = 0; i < PROJECT_COLORS.length; i++) used.push(nextProjectColor(used));
    expect(new Set(used).size).toBe(PROJECT_COLORS.length);
    expect(nextProjectColor(used)).toBe(PROJECT_COLORS[0].hex);
  });

  it("ignores colours outside the palette and empty ones", () => {
    expect(nextProjectColor([null, "#123456", PROJECT_COLORS[0].hex])).toBe(PROJECT_COLORS[1].hex);
  });

  it("accepts only lowercase #rrggbb", () => {
    expect(isProjectColor("#2563eb")).toBe(true);
    expect(isProjectColor("#2563EB")).toBe(false);
    expect(isProjectColor("blue")).toBe(false);
  });
});
