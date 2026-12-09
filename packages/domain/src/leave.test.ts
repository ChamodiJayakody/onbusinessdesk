import { describe, expect, it } from "vitest";
import {
  formatLeaveDays,
  leaveDatesProblem,
  leaveDays,
  rangesOverlap,
  readAllowances,
  workingWeight,
} from "./leave";

// 2026-12-07 is a Monday; 12-12 Saturday; 12-13 Sunday
describe("leave", () => {
  it("weighs days by the work week", () => {
    expect(workingWeight("2026-12-07", "mon_fri")).toBe(1);
    expect(workingWeight("2026-12-13", "mon_sat")).toBe(0);
    expect(workingWeight("2026-12-12", "mon_fri")).toBe(0);
    expect(workingWeight("2026-12-12", "mon_sat_half")).toBe(0.5);
    expect(workingWeight("2026-12-12", "mon_sat")).toBe(1);
  });

  it("counts working days in a range", () => {
    const week = { startDate: "2026-12-07", endDate: "2026-12-13" };
    expect(leaveDays(week, "mon_fri")).toBe(5);
    expect(leaveDays(week, "mon_sat_half")).toBe(5.5);
    expect(leaveDays(week, "mon_sat")).toBe(6);
    expect(
      leaveDays({ startDate: "2026-12-08", endDate: "2026-12-08", halfDay: "am" }, "mon_fri"),
    ).toBe(0.5);
    expect(
      leaveDays({ startDate: "2026-12-13", endDate: "2026-12-13", halfDay: "pm" }, "mon_fri"),
    ).toBe(0);
  });

  it("explains bad dates", () => {
    expect(
      leaveDatesProblem({ startDate: "2026-12-09", endDate: "2026-12-08" }, "mon_fri"),
    ).toMatch(/before/);
    expect(
      leaveDatesProblem(
        { startDate: "2026-12-08", endDate: "2026-12-09", halfDay: "am" },
        "mon_fri",
      ),
    ).toMatch(/half day/);
    expect(
      leaveDatesProblem({ startDate: "2026-12-12", endDate: "2026-12-13" }, "mon_fri"),
    ).toMatch(/not working/);
    expect(
      leaveDatesProblem({ startDate: "2026-01-01", endDate: "2026-06-01" }, "mon_fri"),
    ).toMatch(/at most/);
    expect(
      leaveDatesProblem({ startDate: "2026-12-08", endDate: "2026-12-10" }, "mon_fri"),
    ).toBeNull();
  });

  it("finds overlaps, formats days, reads allowances", () => {
    const a = { startDate: "2026-12-08", endDate: "2026-12-10" };
    expect(rangesOverlap(a, { startDate: "2026-12-10", endDate: "2026-12-12" })).toBe(true);
    expect(rangesOverlap(a, { startDate: "2026-12-11", endDate: "2026-12-12" })).toBe(false);
    expect(formatLeaveDays(0.5)).toBe("½ day");
    expect(formatLeaveDays(1)).toBe("1 day");
    expect(formatLeaveDays(2.5)).toBe("2.5 days");
    expect(readAllowances({ annual: 20, casual: "x", sick: -1 })).toEqual({
      annual: 20,
      casual: 7,
      sick: 7,
    });
    expect(readAllowances(null)).toEqual({ annual: 14, casual: 7, sick: 7 });
  });
});
