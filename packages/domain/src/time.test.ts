import { describe, expect, it } from "vitest";
import {
  addDays,
  clock,
  dateIn,
  elapsedMinutes,
  hoursHundredths,
  isIsoDate,
  timeValueMinor,
  weekDays,
  weekStart,
} from "./time";

describe("time rules", () => {
  it("counts whole minutes, at least one and at most a day", () => {
    const t = new Date("2026-12-07T09:00:00Z");
    expect(elapsedMinutes(t, new Date("2026-12-07T10:29:40Z"))).toBe(90);
    expect(elapsedMinutes(t, new Date("2026-12-07T09:00:10Z"))).toBe(1);
    expect(elapsedMinutes(t, new Date("2026-12-09T09:00:00Z"))).toBe(1440);
  });

  it("finds the Monday of a week", () => {
    expect(weekStart("2026-12-06")).toBe("2026-11-30"); // Sunday
    expect(weekStart("2026-12-07")).toBe("2026-12-07"); // Monday
    expect(weekStart("2026-12-10")).toBe("2026-12-07");
    expect(weekDays("2026-12-28")).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
      "2027-01-03",
    ]);
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });

  it("checks dates and reads a day in a time zone", () => {
    expect(isIsoDate("2026-02-29")).toBe(false);
    expect(isIsoDate("2028-02-29")).toBe(true);
    // 20:00 UTC is already the next day in Colombo (UTC+5:30)
    expect(dateIn(new Date("2026-12-06T20:00:00Z"), "Asia/Colombo")).toBe("2026-12-07");
  });

  it("prices time and turns it into invoice hours", () => {
    expect(timeValueMinor(90, 450000n)).toBe(675000n);
    expect(timeValueMinor(20, 100n)).toBe(33n); // 33.33 cents rounds to 33
    expect(hoursHundredths(90)).toBe(150);
    expect(hoursHundredths(20)).toBe(33);
    expect(clock(3725)).toBe("1:02:05");
  });
});
