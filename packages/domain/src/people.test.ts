import { describe, expect, it } from "vitest";
import { leaveDatesProblem, leaveDays } from "./leave";
import { closedOn, serviceLength, SRI_LANKA_HOLIDAYS } from "./people";

describe("service length", () => {
  it("counts whole years and months", () => {
    expect(serviceLength("2023-10-15", "2026-12-11")).toBe("3 years 1 month");
    expect(serviceLength("2026-07-11", "2026-12-11")).toBe("5 months");
    expect(serviceLength("2026-12-01", "2026-12-11")).toBe("Less than a month");
    expect(serviceLength("2027-01-04", "2026-12-11")).toBe("Not started yet");
    expect(serviceLength("2025-12-11", "2026-12-11")).toBe("1 year");
  });
});

describe("Sri Lanka holidays", () => {
  it("has the gazetted days in order, with real dates", () => {
    for (const [year, days] of Object.entries(SRI_LANKA_HOLIDAYS)) {
      expect(days.length).toBeGreaterThanOrEqual(25);
      for (const d of days) {
        expect(d.date.startsWith(year)).toBe(true);
        expect(Number.isNaN(new Date(`${d.date}T00:00:00Z`).getTime())).toBe(false);
      }
      const dates = days.map((d) => d.date);
      expect([...dates].sort()).toEqual(dates);
    }
    expect(SRI_LANKA_HOLIDAYS[2027]!.filter((d) => d.kind === "mercantile")).toHaveLength(8);
  });

  it("closes on public-only days only when the business picks every holiday", () => {
    expect(closedOn("public", "all")).toBe(true);
    expect(closedOn("public", "poya_mercantile")).toBe(false);
    expect(closedOn("poya", "poya_mercantile")).toBe(true);
    expect(closedOn("company", "poya_mercantile")).toBe(true);
  });
});

describe("leave around holidays", () => {
  const closed = new Set(["2027-04-13", "2027-04-14"]);
  it("doesn't count holidays as leave days", () => {
    // Mon 12 to Fri 16 April 2027, with New Year on Tue and Wed
    const r = { startDate: "2027-04-12", endDate: "2027-04-16" };
    expect(leaveDays(r, "mon_fri")).toBe(5);
    expect(leaveDays(r, "mon_fri", closed)).toBe(3);
  });
  it("says so when every day asked for is a holiday", () => {
    const r = { startDate: "2027-04-13", endDate: "2027-04-14" };
    expect(leaveDatesProblem(r, "mon_fri", closed)).toBe(
      "Those days are holidays, so you don't need leave.",
    );
    expect(leaveDatesProblem({ ...r, halfDay: null }, "mon_fri")).toBeNull();
  });
});
