import { describe, expect, it } from "vitest";
import { displayName } from "./names";

describe("displayName", () => {
  it("uses the full name when there is one", () => {
    expect(displayName("  Nimali Perera ", "x@y.lk")).toBe("Nimali Perera");
  });
  it("otherwise makes a name from the email, never the whole address", () => {
    expect(displayName(null, "nimali.perera@x.lk")).toBe("Nimali Perera");
    expect(displayName("", "kasun_s-99@x.lk")).toBe("Kasun S");
    expect(displayName(null, "CHAMODI@gmail.com")).toBe("Chamodi");
    expect(displayName(null, "1234@x.lk")).toBe("Team member");
  });
});
