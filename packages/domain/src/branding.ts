/**
 * Business branding: the logo size, the two colours and the departments a business switches on in its
 * setup wizard (Blueprint §18.2 department templates). Pure rules, no database and no browser.
 */

/** The logo is always a square PNG of exactly this many pixels per side (the wizard crops to it). */
export const LOGO_SIZE = 256;
/** A 256 px PNG is normally 5 to 40 KB; this keeps a bad upload from bloating every page. */
export const LOGO_MAX_BYTES = 120_000;

/** Defaults used until a business picks its own colours (the original onbusinessdesk look). */
export const DEFAULT_PRIMARY = "#1e3a5f";
export const DEFAULT_SECONDARY = "#1b1a18";

export const DEPARTMENT_KEYS = [
  "executive",
  "projects",
  "crm",
  "sales",
  "logistics",
  "marketing",
  "people",
  "support",
  "finance",
  "admin",
] as const;
export type DepartmentKey = (typeof DEPARTMENT_KEYS)[number];

export type DepartmentInfo = {
  key: DepartmentKey;
  /** The default name; a business can rename it (sidebar section title). */
  title: string;
  description: string;
  /** Always on: Team and Settings live here, so a business cannot switch it off. */
  required: boolean;
  /**
   * Has pages yet. Departments without pages are hidden from the setup wizard and settings, and
   * stay switched on, so they appear by themselves once their pages are added.
   */
  available: boolean;
};

export const DEPARTMENTS: readonly DepartmentInfo[] = [
  {
    key: "executive",
    title: "Executive & Strategy",
    description: "Goals, milestones and the owner's reports.",
    required: false,
    available: false,
  },
  {
    key: "projects",
    title: "Operations",
    description: "Projects, clients and tasks.",
    required: false,
    available: true,
  },
  {
    key: "crm",
    title: "CRM",
    description: "Clients, follow-ups and the deals pipeline.",
    required: false,
    available: true,
  },
  {
    key: "sales",
    title: "Sales",
    description: "Quotes and selling your products and services.",
    required: false,
    available: true,
  },
  {
    key: "logistics",
    title: "Logistics",
    description: "Stock: what you have, what comes in and what runs low.",
    required: false,
    available: true,
  },
  {
    key: "marketing",
    title: "Marketing & Growth",
    description: "Campaigns and content planning.",
    required: false,
    available: false,
  },
  {
    key: "people",
    title: "People & HR",
    description: "Staff directory, leave and onboarding.",
    required: false,
    available: true,
  },
  {
    key: "support",
    title: "Customer Support",
    description: "Client tickets and replies.",
    required: false,
    available: false,
  },
  {
    key: "finance",
    title: "Finance & Accounting",
    description: "Invoices, payments, income and expenses.",
    required: false,
    available: true,
  },
  {
    key: "admin",
    title: "IT & Administration",
    description: "Team and settings. Always on.",
    required: true,
    available: true,
  },
];

/** The departments a business can choose today (the ones with pages). */
export const AVAILABLE_DEPARTMENTS: readonly DepartmentInfo[] = DEPARTMENTS.filter(
  (d) => d.available,
);

/** Every business gets all departments unless it chose fewer. */
export const ALL_DEPARTMENTS: DepartmentKey[] = DEPARTMENTS.map((d) => d.key);

export const isDepartmentKey = (v: string): v is DepartmentKey =>
  (DEPARTMENT_KEYS as readonly string[]).includes(v);

export const departmentInfo = (key: DepartmentKey): DepartmentInfo =>
  DEPARTMENTS.find((d) => d.key === key)!;

/**
 * Keeps only known keys, removes duplicates and always includes the required ones and the ones
 * without pages yet (they can't be chosen, so they stay on until they can).
 */
export function normalizeDepartments(input: readonly string[] | null | undefined): DepartmentKey[] {
  if (!input) return [...ALL_DEPARTMENTS];
  const wanted = new Set(input);
  return DEPARTMENTS.filter((d) => d.required || !d.available || wanted.has(d.key)).map(
    (d) => d.key,
  );
}

// ---------- colours ----------

const HEX = /^#[0-9a-fA-F]{6}$/;

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && HEX.test(value);
}

type Rgb = [number, number, number];

function toRgb(hex: string): Rgb {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
}

function toHex([r, g, b]: Rgb): string {
  return (
    "#" +
    [r, g, b]
      .map((v) =>
        Math.round(Math.min(255, Math.max(0, v)))
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

/** WCAG relative luminance. */
function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two colours (1 to 21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Mixes `hex` toward `other` by `amount` (0 = hex, 1 = other). */
export function mix(hex: string, other: string, amount: number): string {
  const a = toRgb(hex);
  const b = toRgb(other);
  return toHex(a.map((v, i) => v + (b[i]! - v) * amount) as Rgb);
}

/** Darkens a colour step by step until white text on it reaches `minContrast`. */
function darkenUntilReadable(hex: string, minContrast: number): string {
  let out = hex.toLowerCase();
  for (let i = 0; i < 40 && contrastRatio(out, "#ffffff") < minContrast; i++) {
    out = mix(out, "#000000", 0.05);
  }
  return out;
}

export type Theme = {
  /** Buttons, links, active items. White text is always readable on it (4.5:1 or better). */
  primary: string;
  /** Soft tint for selected rows and badges, with `primary` as its text colour. */
  primarySoft: string;
  /** Gradient ends for the banner, buttons and logo tile. */
  gradientFrom: string;
  gradientTo: string;
  /** The sidebar and top bar. White text is always readable on it (7:1 or better). */
  frame: string;
  frameForeground: string;
  frameMuted: string;
  /**
   * The colour exactly as chosen, for highlights that carry no small text of their own: the active
   * sidebar item, dots, accent lines. A bright yellow stays yellow here even though buttons use
   * the darkened `primary`.
   */
  brand: string;
  /** Text on `brand`: dark on light colours, white on dark ones (whichever reads better). */
  onBrand: string;
  /** True when we had to darken a chosen colour so text stays readable. */
  adjusted: boolean;
};

/**
 * Turns the two chosen colours into the colours the app actually uses.
 * A colour that is too light for white text is darkened (never silently ignored), so a business
 * cannot end up with unreadable buttons or an unreadable sidebar.
 */
export function buildTheme(primary: string | null, secondary: string | null): Theme {
  const wantedPrimary = isHexColor(primary) ? primary.toLowerCase() : DEFAULT_PRIMARY;
  const wantedFrame = isHexColor(secondary) ? secondary.toLowerCase() : DEFAULT_SECONDARY;
  const p = darkenUntilReadable(wantedPrimary, 4.5);
  const frame = darkenUntilReadable(wantedFrame, 7);
  return {
    primary: p,
    primarySoft: mix(p, "#ffffff", 0.92),
    gradientFrom: p,
    gradientTo: mix(p, "#000000", 0.28),
    frame,
    frameForeground: mix(frame, "#ffffff", 0.78),
    frameMuted: mix(frame, "#ffffff", 0.58),
    brand: wantedPrimary,
    onBrand:
      contrastRatio(wantedPrimary, "#151a24") >= contrastRatio(wantedPrimary, "#ffffff")
        ? "#151a24"
        : "#ffffff",
    adjusted: p !== wantedPrimary || frame !== wantedFrame,
  };
}

// ---------- logo ----------

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const DATA_URL_PREFIX = "data:image/png;base64,";

export type LogoCheck = { ok: true } | { ok: false; reason: string };

/**
 * Checks a logo sent by the browser, from the bytes themselves (never trusting the file name or the
 * browser's claim): it must be a PNG, exactly LOGO_SIZE × LOGO_SIZE, and small enough.
 */
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Decodes base64 to bytes (the domain package has no Node or browser APIs). Input is pre-validated. */
function base64ToBytes(b64: string): number[] {
  const out: number[] = [];
  let bits = 0;
  let acc = 0;
  for (const ch of b64) {
    if (ch === "=") break;
    acc = (acc << 6) | B64.indexOf(ch);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((acc >> bits) & 0xff);
    }
  }
  return out;
}

export function checkLogoDataUrl(value: string): LogoCheck {
  if (!value.startsWith(DATA_URL_PREFIX)) return { ok: false, reason: "The logo must be a PNG." };
  const b64 = value.slice(DATA_URL_PREFIX.length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64) || b64.length % 4 !== 0) {
    return { ok: false, reason: "The logo is not valid." };
  }
  // 4 base64 characters carry 3 bytes
  const size = (b64.length / 4) * 3 - (b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0);
  if (size > LOGO_MAX_BYTES) return { ok: false, reason: "The logo file is too large." };
  const bytes = base64ToBytes(b64.slice(0, 44)); // the signature and the IHDR chunk are in the first 33 bytes
  if (size < 33 || PNG_SIGNATURE.some((b, i) => bytes[i] !== b)) {
    return { ok: false, reason: "The logo must be a PNG." };
  }
  const be32 = (at: number) =>
    ((bytes[at]! << 24) | (bytes[at + 1]! << 16) | (bytes[at + 2]! << 8) | bytes[at + 3]!) >>> 0;
  if (be32(16) !== LOGO_SIZE || be32(20) !== LOGO_SIZE) {
    return { ok: false, reason: `The logo must be exactly ${LOGO_SIZE} × ${LOGO_SIZE} pixels.` };
  }
  return { ok: true };
}
