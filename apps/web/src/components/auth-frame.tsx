import { Logo } from "./logo";

const QUESTIONS = [
  { text: "Who still owes me money?", dot: "bg-[#f05a5f]", align: "self-start" },
  { text: "Which projects are running late?", dot: "bg-[#f2a33c]", align: "self-end" },
  { text: "What did we spend on travel?", dot: "bg-primary", align: "self-center" },
];

/**
 * The frame for pages before you're inside a business: sign in, create a business, accept an
 * invitation. A light grid background, the logo in a white pill, and the page's card.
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
    <div className="flex min-h-screen flex-col gap-9 bg-[#eef0fa] bg-[linear-gradient(rgb(66_85_245/0.06)_1px,transparent_1px),linear-gradient(90deg,rgb(66_85_245/0.06)_1px,transparent_1px)] bg-[size:40px_40px] px-4 pt-5 pb-12 text-foreground sm:px-8">
      <header className="mx-auto flex w-full max-w-[1040px] items-center rounded-full bg-card py-2.5 pr-3 pl-5 shadow-[0_10px_30px_rgb(18_23_51/0.08)]">
        <Logo tone="light" />
      </header>
      <div className="mx-auto flex w-full max-w-[1180px] flex-1 flex-wrap items-center justify-center gap-12">
        {hero && (
          <section className="hidden max-w-[560px] flex-[1_1_460px] flex-col gap-5 lg:flex">
            <span className="inline-flex items-center gap-2 self-start rounded-full border border-[#c9d0fb] bg-[#e3e7ff] px-3.5 py-2 text-xs font-bold tracking-[0.08em] text-[#3346d8] uppercase">
              <span aria-hidden className="size-[7px] rounded-full bg-primary" />
              Business OS for small teams
            </span>
            <h1 className="text-[56px] leading-[1.03] font-extrabold tracking-[-0.035em]">
              Your whole business, on <span className="text-primary">one desk.</span>
            </h1>
            <p className="max-w-[500px] text-lg leading-relaxed text-muted-foreground">
              Projects, tasks, clients, invoices and payments in one place, with the right access
              for every person on your team.
            </p>
            <div className="mt-2 flex max-w-[440px] flex-col gap-3">
              {QUESTIONS.map((q) => (
                <span
                  key={q.text}
                  className={`${q.align} inline-flex items-center gap-2 rounded-full bg-card px-4 py-2.5 text-sm font-semibold shadow-[0_8px_24px_rgb(18_23_51/0.08)]`}
                >
                  <span aria-hidden className={`size-[7px] rounded-full ${q.dot}`} />
                  {q.text}
                </span>
              ))}
            </div>
          </section>
        )}
        <main className="w-full max-w-[440px] rounded-[28px] bg-card p-7 shadow-[0_30px_70px_rgb(18_23_51/0.12)] sm:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
