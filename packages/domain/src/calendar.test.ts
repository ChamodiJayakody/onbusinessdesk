import { describe, expect, it } from "vitest";
import { addMonths, eventDays, eventIcs, isTime, monthGrid, timeIn, zonedTime } from "./calendar";

const TZ = "Asia/Colombo";

describe("calendar rules", () => {
  it("turns local times into instants and back", () => {
    const t = zonedTime("2026-12-07", "10:00", TZ);
    expect(t.toISOString()).toBe("2026-12-07T04:30:00.000Z");
    expect(timeIn(t, TZ)).toBe("10:00");
    // a zone with summer time
    expect(zonedTime("2026-07-01", "09:00", "Europe/London").toISOString()).toBe(
      "2026-07-01T08:00:00.000Z",
    );
    expect(isTime("23:59")).toBe(true);
    expect(isTime("24:00")).toBe(false);
  });

  it("builds a six-week month grid starting on Monday", () => {
    const g = monthGrid("2026-12");
    expect(g).toHaveLength(42);
    expect(g[0]).toBe("2026-11-30");
    expect(g[41]).toBe("2027-01-10");
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
  });

  it("lists the days an event covers", () => {
    const s = zonedTime("2026-12-07", "22:00", TZ);
    expect(eventDays(s, zonedTime("2026-12-08", "01:00", TZ), TZ)).toEqual([
      "2026-12-07",
      "2026-12-08",
    ]);
    // ending exactly at midnight stays on one day
    expect(eventDays(s, zonedTime("2026-12-08", "00:00", TZ), TZ)).toEqual(["2026-12-07"]);
    // all-day, 7th to 9th inclusive (both stored as midnight)
    expect(
      eventDays(
        zonedTime("2026-12-07", "00:00", TZ),
        zonedTime("2026-12-09", "00:00", TZ),
        TZ,
        true,
      ),
    ).toEqual(["2026-12-07", "2026-12-08", "2026-12-09"]);
  });

  it("writes an .ics file", () => {
    const ics = eventIcs({
      id: "abc",
      title: "Client call, Acme; phase 2",
      description: "Agenda:\nscope",
      location: "Zoom",
      startsAt: zonedTime("2026-12-07", "10:00", TZ),
      endsAt: zonedTime("2026-12-07", "11:00", TZ),
      allDay: false,
      timeZone: TZ,
      updatedAt: new Date("2026-12-01T00:00:00Z"),
    });
    expect(ics).toContain("DTSTART:20261207T043000Z");
    expect(ics).toContain("SUMMARY:Client call\\, Acme\\; phase 2");
    expect(ics).toContain("DESCRIPTION:Agenda:\\nscope");
    const allDay = eventIcs({
      id: "x",
      title: "Poya holiday",
      description: null,
      location: null,
      startsAt: zonedTime("2026-12-23", "00:00", TZ),
      endsAt: zonedTime("2026-12-23", "00:00", TZ),
      allDay: true,
      timeZone: TZ,
      updatedAt: new Date(),
    });
    expect(allDay).toContain("DTSTART;VALUE=DATE:20261223");
    expect(allDay).toContain("DTEND;VALUE=DATE:20261224");
  });
});
