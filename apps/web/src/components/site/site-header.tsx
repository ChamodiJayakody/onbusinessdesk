import Link from "next/link";
import { Logo } from "@/components/logo";

/** The white pill at the top of the public pages: the logo on the left, links on the right. */
export function SiteHeader({ children }: { children?: React.ReactNode }) {
  return (
    <header className="mx-auto flex w-full max-w-[1100px] items-center gap-3 rounded-lg bg-card py-2 pr-2 pl-4 shadow-[0_1px_2px_rgb(18_23_51/0.06)]">
      <Link href="/" aria-label="onbusinessdesk home">
        <Logo tone="light" />
      </Link>
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </header>
  );
}

/** The light grid background shared by the landing page and the business picker. */
export const SITE_BACKGROUND =
  "min-h-screen bg-[#eef0fa] bg-[linear-gradient(rgb(66_85_245/0.06)_1px,transparent_1px),linear-gradient(90deg,rgb(66_85_245/0.06)_1px,transparent_1px)] bg-[size:40px_40px] px-4 pt-4 pb-12 text-foreground sm:px-8";
