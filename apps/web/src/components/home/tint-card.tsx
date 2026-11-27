import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

/** Card colours by topic: the soft tint fades into white under the heading. */
export const TINTS = {
  blue: { wash: "from-[#eaf0ff]", tile: "bg-[#d8e2ff] text-[#3d5afe]" },
  amber: { wash: "from-[#fff4e3]", tile: "bg-[#ffe7c2] text-[#9a5b00]" },
  green: { wash: "from-[#e6f7ee]", tile: "bg-[#cdefdc] text-[#13703f]" },
  purple: { wash: "from-[#f0ebff]", tile: "bg-[#e1d8ff] text-[#6b45e0]" },
  teal: { wash: "from-[#e3f6f4]", tile: "bg-[#c9eeea] text-[#0f6e65]" },
} as const;

export function TintCard({
  tint,
  icon: Icon,
  title,
  href,
  linkLabel = "View all",
  className,
  children,
}: {
  tint: keyof typeof TINTS;
  icon: LucideIcon;
  title: string;
  href?: string;
  linkLabel?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const t = TINTS[tint];
  return (
    <section
      className={cn(
        "rounded-lg border bg-card p-4",
        className,
      )}
    >
      <div className="mb-2.5 flex items-center gap-2">
        <span className={cn("flex size-7 items-center justify-center rounded-md", t.tile)}>
          <Icon className="size-4" aria-hidden />
        </span>
        <h2 className="text-sm font-bold">{title}</h2>
        {href && (
          <Link
            href={href}
            className="ml-auto text-xs font-semibold text-muted-foreground hover:text-foreground"
          >
            {linkLabel} ›
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
