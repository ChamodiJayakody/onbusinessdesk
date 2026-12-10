import { AVAILABLE_DEPARTMENTS, buildTheme, type DepartmentKey } from "@obd/domain";
import { initials } from "@/lib/initials";
import { themeStyle } from "@/lib/theme";

/**
 * A small picture of the business's workspace, drawn with the chosen name, logo, colours and
 * departments, so the person sees the result while they set it up. Not interactive.
 */
export function BrandPreview({
  name,
  logo,
  primary,
  secondary,
  departments,
}: {
  name: string;
  logo: string;
  primary: string | null;
  secondary: string | null;
  departments: readonly DepartmentKey[];
}) {
  const theme = buildTheme(primary, secondary);
  const shown = name.trim() || "Your business";
  const sections = AVAILABLE_DEPARTMENTS.filter((d) => departments.includes(d.key));
  return (
    <div
      aria-hidden
      style={themeStyle({ primaryColor: primary, secondaryColor: secondary })}
      className="overflow-hidden rounded-lg border bg-background shadow-[0_8px_24px_rgb(18_23_51/0.10)]"
    >
      <div className="flex min-h-[300px]">
        <div className="flex w-[42%] max-w-[170px] flex-col gap-3 bg-frame p-3 text-frame-foreground">
          <div className="flex items-center gap-2">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- the unsaved logo being previewed
              <img src={logo} alt="" className="size-7 rounded-md bg-white object-cover" />
            ) : (
              <span className="bg-brand-gradient flex size-7 items-center justify-center rounded-md text-[11px] font-extrabold text-white">
                {initials(shown)}
              </span>
            )}
            <span className="truncate text-[13px] font-bold text-white">{shown}</span>
          </div>
          <div className="rounded-md bg-white/10 px-2 py-1.5 text-xs font-semibold text-white">
            Home
          </div>
          {sections.map((d) => (
            <div key={d.key} className="grid gap-1">
              <span className="text-[10px] font-bold tracking-wide text-frame-muted uppercase">
                {d.title}
              </span>
              <span className="h-2 w-4/5 rounded bg-white/15" />
              <span className="h-2 w-3/5 rounded bg-white/10" />
            </div>
          ))}
        </div>
        <div className="grid flex-1 content-start gap-3 p-3">
          <div className="bg-brand-gradient rounded-md px-3 py-2.5 text-white">
            <p className="text-[11px] opacity-80">Welcome back</p>
            <p className="text-sm font-bold">{shown}</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-md border bg-card p-2">
              <p className="text-[10px] text-muted-foreground">Open invoices</p>
              <p className="text-sm font-bold">12</p>
            </div>
            <div className="rounded-md border bg-card p-2">
              <p className="text-[10px] text-muted-foreground">Tasks due</p>
              <p className="text-sm font-bold">5</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="bg-brand-gradient rounded-md px-3 py-1.5 text-[11px] font-bold text-white">
              New invoice
            </span>
            <span className="rounded-md bg-secondary px-3 py-1.5 text-[11px] font-bold text-secondary-foreground">
              View all
            </span>
          </div>
        </div>
      </div>
      {theme.adjusted && (
        <p className="sr-only">Colours were darkened a little so text stays readable.</p>
      )}
    </div>
  );
}
