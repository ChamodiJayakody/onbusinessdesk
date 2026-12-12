import type { NavSection } from "./navigation";

/**
 * How one person arranged their sidebar: the order of the departments, the order of the links
 * and the links they hid. Only links they already have permission for are ever listed, so
 * arranging can't show anything new; it only reorders and hides.
 */
export type NavPrefs = { sections: string[]; links: string[]; hidden: string[] };

export const NAV_COOKIE = "obd_nav";
export const EMPTY_NAV: NavPrefs = { sections: [], links: [], hidden: [] };
/** Home always stays, so there's a way back. */
export const ALWAYS_SHOWN = "/dashboard";

export const sectionKey = (s: NavSection) => s.department ?? "personal";

export function parseNavPrefs(raw: string | undefined): NavPrefs {
  if (!raw) return EMPTY_NAV;
  try {
    const v = JSON.parse(decodeURIComponent(raw)) as Partial<NavPrefs>;
    const list = (x: unknown) =>
      Array.isArray(x) ? x.filter((i): i is string => typeof i === "string").slice(0, 100) : [];
    return { sections: list(v.sections), links: list(v.links), hidden: list(v.hidden) };
  } catch {
    return EMPTY_NAV;
  }
}

/** Browser only: remembers the arrangement for a year (read by the dashboard layout). */
export function rememberNavPrefs(p: NavPrefs) {
  document.cookie = `${NAV_COOKIE}=${encodeURIComponent(JSON.stringify(p))}; path=/; max-age=31536000; samesite=lax`;
}
export function forgetNavPrefs() {
  document.cookie = `${NAV_COOKIE}=; path=/; max-age=0; samesite=lax`;
}

/** Sorts by the saved order; anything not in it (new pages) keeps its place after the saved ones. */
function byOrder<T>(items: T[], key: (t: T) => string, order: string[]): T[] {
  const rank = new Map(order.map((k, i) => [k, i]));
  return items
    .map((item, i) => ({ item, i, r: rank.get(key(item)) }))
    .sort((a, b) => (a.r ?? 1000 + a.i) - (b.r ?? 1000 + b.i))
    .map((x) => x.item);
}

/** Arranges the sections, with `hidden` links taken out (and sections left empty dropped). */
export function arrangeSections(
  sections: NavSection[],
  prefs: NavPrefs,
  { keepHidden = false } = {},
): NavSection[] {
  return byOrder(sections, sectionKey, prefs.sections)
    .map((s) => ({
      ...s,
      links: byOrder(s.links, (l) => l.href, prefs.links).filter(
        (l) => keepHidden || l.href === ALWAYS_SHOWN || !prefs.hidden.includes(l.href),
      ),
    }))
    .filter((s) => s.links.length > 0);
}
