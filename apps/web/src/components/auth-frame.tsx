import Link from "next/link";
import { SitePage } from "./site/site-header";
import { Logo } from "./logo";
import { CARD_GRID } from "./site/grid-lines";
import { cn } from "@/lib/utils";

const QUESTIONS = [
  { text: "Who still owes me money?", dot: "bg-[#f43f5e]", align: "self-start" },
  { text: "Which projects are running late?", dot: "bg-[#fb923c]", align: "self-end" },
  { text: "What did we spend on travel?", dot: "bg-[#fbbf24]", align: "self-center" },
];

/**
 * The frame for pages before you're inside a business: sign in, create a business, accept an
 * invitation. The site's background, the logo in a glass bar, and the page's white card with the
 * same faint grid as the landing page's cards.
 * `hero` adds the big headline on the left (the sign-in page).
 */
export function AuthFrame({
  hero = false,
  children,
}: {
  hero?: boolean;
  children: React.ReactNode;
}) {
  return (
    <SitePage className="flex flex-col gap-9 pt-5">
      <header className="sticky top-3 z-30 mx-auto flex w-full max-w-[1040px] items-center rounded-full border border-white/70 bg-white/65 py-2 pr-3 pl-5 shadow-[0_1px_2px_rgb(23_24_28/0.04),0_10px_30px_rgb(23_24_28/0.08)] backdrop-blur-md">
        <Link href="/" aria-label="onbusinessdesk home">
          <Logo tone="light" />
        </Link>
      </header>
      <div className="mx-auto flex w-full max-w-[1180px] flex-1 flex-wrap items-center justify-center gap-12">
        {hero && (
          <section className="hidden max-w-[560px] flex-[1_1_460px] flex-col gap-5 lg:flex">
            <span className="inline-flex items-center gap-2 self-start rounded-full border border-[#e7e3dc] bg-white px-3.5 py-2 text-xs font-bold tracking-[0.16em] text-[#3c3f47] uppercase">
              <span aria-hidden className="size-[7px] rounded-full bg-[#fb923c]" />
              Business OS for small teams
            </span>
            <h1 className="text-[56px] leading-[1.03] font-extrabold tracking-[-0.035em] text-[#17181c]">
              Your whole business, on{" "}
              <span className="bg-gradient-to-r from-[#fbbf24] via-[#fb923c] to-[#f43f5e] bg-clip-text text-transparent">
                one desk
              </span>
              <span className="text-[#fb923c]">.</span>
            </h1>
            <p className="max-w-[500px] text-lg leading-relaxed text-[#5b5e66]">
              Projects, tasks, clients, invoices and payments in one place, with the right access
              for every person on your team.
            </p>
            <div className="mt-2 flex max-w-[440px] flex-col gap-3">
              {QUESTIONS.map((q) => (
                <span
                  key={q.text}
                  className={`${q.align} inline-flex items-center gap-2 rounded-full border border-[#e7e3dc] bg-white px-4 py-2.5 text-sm font-semibold text-[#17181c] shadow-[0_1px_2px_rgb(23_24_28/0.04),0_10px_30px_rgb(23_24_28/0.07)]`}
                >
                  <span aria-hidden className={`size-[7px] rounded-full ${q.dot}`} />
                  {q.text}
                </span>
              ))}
            </div>
          </section>
        )}
        <main
          data-reveal
          className={cn(
            "w-full max-w-[440px] rounded-3xl border border-[#e7e3dc] bg-white p-7 shadow-[0_2px_4px_rgb(23_24_28/0.04),0_24px_60px_rgb(23_24_28/0.10)] sm:p-8",
            CARD_GRID,
          )}
        >
          {children}
        </main>
      </div>
    </SitePage>
  );
}
