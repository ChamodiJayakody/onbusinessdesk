import Link from "next/link";
import { Logo } from "@/components/logo";

/** The frosted pill at the top of the public pages: the logo on the left, links on the right. */
export function SiteHeader({ children }: { children?: React.ReactNode }) {
  return (
    <header className="relative z-20 mx-auto flex w-full max-w-[1100px] items-center gap-3 rounded-2xl border border-white/80 bg-white/70 py-2 pr-2 pl-4 shadow-[0_2px_12px_rgb(60_50_30/0.06)] backdrop-blur-md">
      <Link href="/" aria-label="onbusinessdesk home">
        <Logo tone="light" />
      </Link>
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </header>
  );
}

/** The warm, faint grid background shared by the landing page and the business picker. */
export const SITE_BACKGROUND =
  "min-h-screen bg-[#f6f3ec] bg-[linear-gradient(rgb(60_50_30/0.045)_1px,transparent_1px),linear-gradient(90deg,rgb(60_50_30/0.045)_1px,transparent_1px)] bg-[size:40px_40px] px-4 pt-4 pb-12 text-foreground sm:px-8";
