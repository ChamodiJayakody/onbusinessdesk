import { cn } from "@/lib/utils";

/**
 * The project's colour as a thin bar on the left of a row or card, so things from the same
 * project are easy to spot. Nothing is drawn without a colour.
 */
export function ColorStrip({
  color,
  className,
  title,
}: {
  color: string | null | undefined;
  className?: string;
  title?: string;
}) {
  if (!color) return null;
  return (
    <span
      aria-hidden={title ? undefined : true}
      title={title}
      className={cn("absolute inset-y-1.5 left-0 w-1 rounded-full", className)}
      style={{ backgroundColor: color }}
    />
  );
}

/** A small round dot in the project's colour (for chips and short labels). */
export function ColorDot({
  color,
  className,
}: {
  color: string | null | undefined;
  className?: string;
}) {
  if (!color) return null;
  return (
    <span
      aria-hidden
      className={cn("inline-block size-2.5 shrink-0 rounded-full", className)}
      style={{ backgroundColor: color }}
    />
  );
}
