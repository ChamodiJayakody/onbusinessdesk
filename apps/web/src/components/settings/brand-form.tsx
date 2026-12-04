"use client";

import { buildTheme, isHexColor, DEFAULT_PRIMARY, DEFAULT_SECONDARY } from "@obd/domain";
import { useState } from "react";
import { updateBrandAction } from "@/app/dashboard/settings/actions";
import { LogoCropper } from "@/components/setup/logo-cropper";
import { ColourField, PRESETS } from "@/components/setup/setup-wizard";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Change the logo and the two brand colours after setup. */
export function BrandForm({
  logoUrl,
  primary: initialPrimary,
  secondary: initialSecondary,
}: {
  logoUrl: string | null;
  primary: string | null;
  secondary: string | null;
}) {
  const [primary, setPrimary] = useState(initialPrimary ?? DEFAULT_PRIMARY);
  const [secondary, setSecondary] = useState(initialSecondary ?? DEFAULT_SECONDARY);
  const [logo, setLogo] = useState("");
  const [logoMode, setLogoMode] = useState<"keep" | "replace" | "remove">("keep");
  const ok = isHexColor(primary) && isHexColor(secondary);
  const adjusted = ok && buildTheme(primary, secondary).adjusted;

  return (
    <form action={updateBrandAction} className="grid gap-6">
      <input type="hidden" name="primaryColor" value={ok ? primary : ""} />
      <input type="hidden" name="secondaryColor" value={ok ? secondary : ""} />
      <input type="hidden" name="logoMode" value={logoMode} />
      <input type="hidden" name="logoPng" value={logoMode === "replace" ? logo : ""} />

      <section className="grid gap-3">
        <h3 className="font-bold">Logo</h3>
        {logoMode === "keep" ? (
          <div className="flex flex-wrap items-center gap-3">
            {logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- the business's private logo
              <img
                src={logoUrl}
                alt="Current logo"
                className="size-16 rounded-md border bg-white object-cover"
              />
            ) : (
              <span className="text-sm text-muted-foreground">No logo yet.</span>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setLogoMode("replace")}
            >
              {logoUrl ? "Change logo" : "Add a logo"}
            </Button>
            {logoUrl && (
              <Button type="button" size="sm" variant="ghost" onClick={() => setLogoMode("remove")}>
                Remove logo
              </Button>
            )}
          </div>
        ) : logoMode === "remove" ? (
          <p className="flex flex-wrap items-center gap-2 text-sm">
            The logo will be removed when you save.
            <Button type="button" size="sm" variant="ghost" onClick={() => setLogoMode("keep")}>
              Undo
            </Button>
          </p>
        ) : (
          <div className="grid gap-2">
            <LogoCropper value={logo} onChange={setLogo} />
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="w-fit"
              onClick={() => {
                setLogoMode("keep");
                setLogo("");
              }}
            >
              Keep the current logo
            </Button>
          </div>
        )}
      </section>

      <section className="grid gap-3">
        <h3 className="font-bold">Colours</h3>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Colour sets">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                setPrimary(p.primary);
                setSecondary(p.secondary);
              }}
              className={cn(
                "flex items-center gap-2 rounded-md border bg-card px-2.5 py-1.5 text-sm font-semibold hover:border-primary",
                primary === p.primary && secondary === p.secondary && "border-primary bg-secondary",
              )}
            >
              <span className="flex overflow-hidden rounded-sm">
                <span className="size-4" style={{ background: p.primary }} />
                <span className="size-4" style={{ background: p.secondary }} />
              </span>
              {p.label}
            </button>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <ColourField
            id="primary-colour"
            label="Primary colour"
            hint="Buttons, links and highlights."
            value={primary}
            onChange={setPrimary}
          />
          <ColourField
            id="secondary-colour"
            label="Secondary colour"
            hint="The sidebar."
            value={secondary}
            onChange={setSecondary}
          />
        </div>
        {adjusted && (
          <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
            One of these is a little light for white text, so it will be darkened slightly.
          </p>
        )}
      </section>

      <Button type="submit" className="w-fit" disabled={!ok || (logoMode === "replace" && !logo)}>
        Save brand
      </Button>
    </form>
  );
}
