import { describe, expect, it } from "vitest";
import { upcomingCelebrations, whenLabel } from "./celebrations";

const person = (name: string, birth: [number, number] | null, joinedOn: string | null) => ({
  userId: name,
  name,
  birthMonth: birth?.[0] ?? null,
  birthDay: birth?.[1] ?? null,
  joinedOn,
});

describe("celebrations", () => {
  it("finds birthdays and work anniversaries around today", () => {
    const list = upcomingCelebrations("2026-12-08", [
      person("Daham", [12, 7], null), // yesterday
      person("Nimali", [12, 8], "2024-12-10"), // today, and 2 years in two days
      person("Kasun", [12, 20], "2026-01-05"), // too far; joined this year
      person("Ayesha", null, "2025-12-15"), // 1 year in a week
    ]);
    expect(list.map((c) => [c.name, c.kind, c.daysAway, c.years])).toEqual([
      ["Daham", "birthday", -1, null],
      ["Nimali", "birthday", 0, null],
      ["Nimali", "anniversary", 2, 2],
      ["Ayesha", "anniversary", 7, 1],
    ]);
  });

  it("crosses the new year and handles 29 February", () => {
    expect(upcomingCelebrations("2026-12-30", [person("A", [1, 2], null)])[0]).toMatchObject({
      date: "2027-01-02",
      daysAway: 3,
    });
    expect(upcomingCelebrations("2027-02-27", [person("B", [2, 29], null)])[0]).toMatchObject({
      date: "2027-02-28",
      daysAway: 1,
    });
    expect(whenLabel(-1)).toBe("Yesterday");
    expect(whenLabel(4)).toBe("In 4 days");
  });
});
