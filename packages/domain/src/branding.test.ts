import { describe, expect, it } from "vitest";
import {
  ALL_DEPARTMENTS,
  LOGO_SIZE,
  buildTheme,
  checkLogoDataUrl,
  contrastRatio,
  isHexColor,
  normalizeDepartments,
} from "./branding";

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function toBase64(bytes: number[]): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const [a, b, c] = [bytes[i]!, bytes[i + 1], bytes[i + 2]];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]!;
    out += b === undefined ? "=" : B64[(n >> 6) & 63]!;
    out += c === undefined ? "=" : B64[n & 63]!;
  }
  return out;
}

/** A tiny valid PNG header of the given size (enough for the size check). */
function pngDataUrl(width: number, height: number): string {
  const bytes = new Array<number>(40).fill(0);
  [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].forEach((v, i) => (bytes[i] = v));
  [..."IHDR"].forEach((ch, i) => (bytes[12 + i] = ch.charCodeAt(0)));
  [width, height].forEach((v, k) => {
    for (let n = 0; n < 4; n++) bytes[16 + k * 4 + n] = (v >>> (24 - 8 * n)) & 0xff;
  });
  return `data:image/png;base64,${toBase64(bytes)}`;
}

describe("departments", () => {
  it("defaults to all of them", () => {
    expect(normalizeDepartments(null)).toEqual(ALL_DEPARTMENTS);
  });
  it("always keeps the required one and the ones without pages, and drops unknown keys", () => {
    const noPagesYet = ["executive", "sales", "marketing", "people", "support"];
    expect(normalizeDepartments(["finance", "nonsense"]).sort()).toEqual(
      [...noPagesYet, "finance", "admin"].sort(),
    );
    expect(normalizeDepartments([]).sort()).toEqual([...noPagesYet, "admin"].sort());
    expect(normalizeDepartments([]).includes("projects")).toBe(false);
  });
});

describe("colours", () => {
  it("accepts only #rrggbb", () => {
    expect(isHexColor("#4255f5")).toBe(true);
    expect(isHexColor("4255f5")).toBe(false);
    expect(isHexColor("#fff")).toBe(false);
    expect(isHexColor("red")).toBe(false);
    expect(isHexColor(null)).toBe(false);
  });
  it("computes contrast", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 0);
    expect(contrastRatio("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
  });
  it("keeps a readable colour as chosen", () => {
    const t = buildTheme("#4255f5", "#0e1424");
    expect(t.primary).toBe("#4255f5");
    expect(t.adjusted).toBe(false);
  });
  it("darkens colours that are too light for white text", () => {
    const t = buildTheme("#ffe066", "#f5f5f5");
    // the chosen yellow stays yellow for highlights, with dark text on it
    expect(t.brand).toBe("#ffe066");
    expect(t.onBrand).toBe("#151a24");
    expect(t.adjusted).toBe(true);
    expect(contrastRatio(t.primary, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.frame, "#ffffff")).toBeGreaterThanOrEqual(7);
  });
  it("falls back to the defaults for missing or bad colours", () => {
    expect(buildTheme(null, null).primary).toBe("#1e3a5f");
    expect(buildTheme("nope", "also nope").frame).toBe("#1b1a18");
  });
});

describe("logo check", () => {
  it("accepts a 256 × 256 PNG", () => {
    expect(checkLogoDataUrl(pngDataUrl(LOGO_SIZE, LOGO_SIZE))).toEqual({ ok: true });
  });
  it("rejects the wrong size, wrong type and junk", () => {
    expect(checkLogoDataUrl(pngDataUrl(300, 256)).ok).toBe(false);
    expect(checkLogoDataUrl(pngDataUrl(256, 100)).ok).toBe(false);
    expect(checkLogoDataUrl("data:image/jpeg;base64,AAAA").ok).toBe(false);
    expect(checkLogoDataUrl("data:image/png;base64,@@@@").ok).toBe(false);
    expect(checkLogoDataUrl("data:image/png;base64,AAAA").ok).toBe(false);
  });
  it("rejects a file that only claims to be a PNG", () => {
    const fake = `data:image/png;base64,${toBase64(new Array<number>(60).fill(1))}`;
    expect(checkLogoDataUrl(fake).ok).toBe(false);
  });
});
