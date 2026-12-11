import Link from "next/link";
import { Logo } from "@/components/logo";
import { cn } from "@/lib/cn";
import { PlusGridBackground } from "./plus-grid-background";
import { ScrollReveal } from "./scroll-reveal";

/** The see-through pill at the top of the public pages: the logo on the left, links on the right. */
export function SiteHeader({ children }: { children?: React.ReactNode }) {
  return (
    <header className="sticky top-3 z-30 mx-auto flex w-full max-w-[1100px] items-center gap-3 rounded-full border border-white/70 bg-white/65 py-1.5 pr-1.5 pl-4 shadow-[0_1px_2px_rgb(23_24_28/0.04),0_10px_30px_rgb(23_24_28/0.08)] backdrop-blur-md">
      <Link href="/" aria-label="onbusinessdesk home">
        <Logo tone="light" />
      </Link>
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </header>
  );
}

/**
 * Every page outside a business (the front page, sign in, your businesses, setting one up):
 * a warm page with faint "+" marks (darker near the pointer) behind white grid cards. Buttons and links
 * use dark ink instead of the app's blue, so nothing blue shows before you're in a business.
 * (The Dark Ember background in components/background-gradient is kept for later.)
 */
const INK = {
  "--primary": "#17181c",
  "--primary-foreground": "#ffffff",
  "--ring": "#17181c",
  "--secondary": "#f1ede6",
  "--secondary-foreground": "#17181c",
} as React.CSSProperties;

export function SitePage({
  className,
  plain = false,
  children,
}: {
  className?: string;
  /** A calm white page with no moving colour shapes (the business list). */
  plain?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      style={INK}
      className={cn(
        "relative isolate min-h-screen bg-white px-4 pt-4 pb-12 text-[#17181c] sm:px-8",
        className,
      )}
    >
      {!plain && <PlusGridBackground />}
      <ScrollReveal />
      {children}
    </div>
  );
}
