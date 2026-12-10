import { describe, expect, it } from "vitest";
import { followUpState, isFollowUpKind } from "./followups";

describe("follow-ups", () => {
  it("places a follow-up against today", () => {
    expect(followUpState("2026-12-09", "2026-12-10", false)).toBe("overdue");
    expect(followUpState("2026-12-10", "2026-12-10", false)).toBe("today");
    expect(followUpState("2026-12-11", "2026-12-10", false)).toBe("upcoming");
    expect(followUpState("2026-12-01", "2026-12-10", true)).toBe("done");
  });
  it("knows the kinds", () => {
    expect(isFollowUpKind("call")).toBe(true);
    expect(isFollowUpKind("fax")).toBe(false);
  });
});
