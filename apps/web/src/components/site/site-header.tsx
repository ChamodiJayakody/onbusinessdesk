import Link from "next/link";
import { DarkEmberBackground } from "@/components/background-gradient/dark-ember-background";
import { Logo } from "@/components/logo";
import { cn } from "@/lib/cn";

/** The dark glass bar at the top of the public pages: the logo on the left, links on the right. */
export function SiteHeader({ children }: { children?: React.ReactNode }) {
  return (
    <header className="relative z-20 mx-auto flex w-full max-w-[1100px] items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.05] py-2 pr-2 pl-4 shadow-[0_10px_30px_rgb(0_0_0/0.25)] backdrop-blur-md">
      <Link href="/" aria-label="onbusinessdesk home">
        <Logo tone="dark" />
      </Link>
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </header>
  );
}

/**
 * Every page outside a business (the front page, sign in, your businesses, setting one up)
 * sits on the Dark Ember background. `data-ember` switches the page text to light colours
 * (see globals.css); white cards on it keep their normal colours.
 */
export function EmberPage({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <DarkEmberBackground
      data-ember=""
      className={cn("min-h-screen px-4 pt-4 pb-12 sm:px-8", className)}
    >
      {children}
    </DarkEmberBackground>
  );
}
