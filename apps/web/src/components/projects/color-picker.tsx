import { PROJECT_COLORS } from "@obd/domain";
import { Check } from "lucide-react";

/**
 * The project's colour: eight swatches (plain radio buttons, so it works without JavaScript).
 * "Automatic" lets the app pick the colour used least so far.
 */
export function ProjectColorPicker({ value }: { value?: string | null }) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium">Colour</legend>
      <div className="flex flex-wrap items-center gap-2">
        {!value && (
          <label className="flex h-9 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-secondary has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50">
            <input type="radio" name="color" value="" defaultChecked className="sr-only" />
            Automatic
          </label>
        )}
        {PROJECT_COLORS.map((c) => (
          <label
            key={c.hex}
            title={c.name}
            className="group relative flex size-9 cursor-pointer items-center justify-center rounded-full ring-offset-2 ring-offset-card has-[:checked]:ring-2 has-[:checked]:ring-foreground/70 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/60"
            style={{ backgroundColor: c.hex }}
          >
            <input
              type="radio"
              name="color"
              value={c.hex}
              defaultChecked={value === c.hex}
              className="peer sr-only"
              aria-label={c.name}
            />
            <Check className="size-4 text-white opacity-0 peer-checked:opacity-100" aria-hidden />
          </label>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        The client takes this colour, and the project&apos;s tasks, invoices, quotes and payments
        show it as a small strip.
      </p>
    </fieldset>
  );
}
