import { buildTheme } from "@obd/domain";
import type { CSSProperties } from "react";

type Colours = { primaryColor: string | null; secondaryColor: string | null };

/**
 * The CSS variables that re-colour the whole app for one business (globals.css reads them).
 * A business with no colours of its own gets nothing, so the original look stays exactly as is.
 */
export function themeStyle(branding: Colours): CSSProperties | undefined {
  if (!branding.primaryColor && !branding.secondaryColor) return undefined;
  const t = buildTheme(branding.primaryColor, branding.secondaryColor);
  return {
    "--primary": t.primary,
    // the dark theme lightens the business colour from this one (globals.css)
    "--primary-base": t.primary,
    "--ring": t.primary,
    "--secondary": t.primarySoft,
    "--secondary-foreground": t.primary,
    "--accent": t.primarySoft,
    "--brand-from": t.gradientFrom,
    "--brand-via": t.gradientFrom,
    "--brand-to": t.gradientTo,
    "--frame": t.frame,
    "--frame-foreground": t.frameForeground,
    "--frame-muted": t.frameMuted,
    "--brand": t.brand,
    "--brand-foreground": t.onBrand,
  } as CSSProperties;
}
