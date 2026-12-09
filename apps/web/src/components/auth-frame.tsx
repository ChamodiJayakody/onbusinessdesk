import Link from "next/link";
import { EmberPage } from "./site/site-header";
import { Logo } from "./logo";

const QUESTIONS = [
  { text: "Who still owes me money?", dot: "bg-[#f43f5e]", align: "self-start" },
  { text: "Which projects are running late?", dot: "bg-[#fb923c]", align: "self-end" },
  { text: "What did we spend on travel?", dot: "bg-[#fbbf24]", align: "self-center" },
];

/**
 * The frame for pages before you're inside a business: sign in, create a business, accept an
 * invitation. The Dark Ember background, the logo in a glass bar, and the page's white card.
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
    <EmberPage className="flex flex-col gap-9 pt-5">
      <header className="mx-auto flex w-full max-w-[1040px] items-center rounded-2xl border border-white/10 bg-white/[0.05] py-2.5 pr-3 pl-5 backdrop-blur-md">
        <Link href="/" aria-label="onbusinessdesk home">
          <Logo tone="dark" />
        </Link>
      </header>
      <div className="mx-auto flex w-full max-w-[1180px] flex-1 flex-wrap items-center justify-center gap-12">
        {hero && (
          <section className="hidden max-w-[560px] flex-[1_1_460px] flex-col gap-5 lg:flex">
            <span className="inline-flex items-center gap-2 self-start rounded-full border border-white/10 bg-white/[0.05] px-3.5 py-2 text-xs font-bold tracking-[0.16em] text-[#e9d8c6] uppercase">
              <span
                aria-hidden
                className="size-[7px] rounded-full bg-[#fb923c] shadow-[0_0_10px_#fb923c]"
              />
              Business OS for small teams
            </span>
            <h1 className="text-[56px] leading-[1.03] font-extrabold tracking-[-0.035em] text-neutral-50">
              Your whole business, on{" "}
              <span className="bg-gradient-to-r from-[#fbbf24] via-[#fb923c] to-[#f43f5e] bg-clip-text text-transparent">
                one desk
              </span>
              <span className="text-[#fb923c]">.</span>
            </h1>
            <p className="max-w-[500px] text-lg leading-relaxed text-neutral-400">
              Projects, tasks, clients, invoices and payments in one place, with the right access
              for every person on your team.
            </p>
            <div className="mt-2 flex max-w-[440px] flex-col gap-3">
              {QUESTIONS.map((q) => (
                <span
                  key={q.text}
                  className={`${q.align} inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-4 py-2.5 text-sm font-semibold text-neutral-100 shadow-[0_10px_30px_rgb(0_0_0/0.3)] backdrop-blur`}
                >
                  <span aria-hidden className={`size-[7px] rounded-full ${q.dot}`} />
                  {q.text}
                </span>
              ))}
            </div>
          </section>
        )}
        <main className="w-full max-w-[440px] rounded-2xl bg-card p-7 shadow-[0_30px_80px_rgb(0_0_0/0.5)] ring-1 ring-white/10 sm:p-8">
          {children}
        </main>
      </div>
    </EmberPage>
  );
}
