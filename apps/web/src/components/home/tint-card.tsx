import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

/** Card colours by topic: the soft tint fades into white under the heading. */
export const TINTS = {
  blue: { wash: "from-[#edf1f6]", tile: "bg-[#dde6f1] text-[#1e3a5f]" },
  amber: { wash: "from-[#fff4e3]", tile: "bg-[#ffe7c2] text-[#9a5b00]" },
  green: { wash: "from-[#e6f7ee]", tile: "bg-[#cdefdc] text-[#13703f]" },
  purple: { wash: "from-[#eef0f4]", tile: "bg-[#dfe3ea] text-[#475569]" },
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
    <section className={cn("rounded-xl border bg-card p-5", className)}>
      <div className="mb-3 flex items-center gap-2.5">
        <span className={cn("flex size-8 items-center justify-center rounded-full", t.tile)}>
          <Icon className="size-4" aria-hidden />
        </span>
        <h2 className="text-[15px] font-medium">{title}</h2>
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
