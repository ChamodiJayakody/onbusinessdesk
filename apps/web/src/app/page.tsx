import {
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  Check,
  Clock3,
  FileText,
  Landmark,
  MessagesSquare,
  Receipt,
  ShieldCheck,
  SquareKanban,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { SITE_BACKGROUND, SiteHeader } from "@/components/site/site-header";
import { ProductTour } from "@/components/site/product-tour";
import { CalendarScene, HomeScene, InvoiceScene } from "@/components/site/tour-scenes";
import { cn } from "@/lib/utils";

/** The small features, each with its own soft colour. */
const FEATURES = [
  {
    icon: SquareKanban,
    title: "Projects and tasks",
    text: "Tables, cards and boards. See what is due today and what is running late.",
    tint: "bg-[#e8eefc] text-[#3056c8]",
  },
  {
    icon: Clock3,
    title: "Time and billing",
    text: "Track time on tasks and bill by the hour, or agree a fixed price.",
    tint: "bg-[#e7f6ef] text-[#1d7a52]",
  },
  {
    icon: CalendarDays,
    title: "Calendar",
    text: "Meetings, visits and due dates together, with invites for the team.",
    tint: "bg-[#fdeee6] text-[#c2551c]",
  },
  {
    icon: TrendingUp,
    title: "Sales pipeline",
    text: "Follow every deal from first call to won, then turn it into a quote.",
    tint: "bg-[#f1ebfd] text-[#6a43c7]",
  },
  {
    icon: Receipt,
    title: "Expenses and receipts",
    text: "Snap the receipt, file the expense and keep VAT in order.",
    tint: "bg-[#fff3d6] text-[#9a6a00]",
  },
  {
    icon: Landmark,
    title: "Bank statements",
    text: "Import your statement and match each line to an invoice or expense.",
    tint: "bg-[#e5f4f7] text-[#16758a]",
  },
  {
    icon: MessagesSquare,
    title: "Team chat",
    text: "Talk about the work right where the work is. No extra app needed.",
    tint: "bg-[#fde9ef] text-[#c0335d]",
  },
];

const STEPS = [
  {
    title: "Create your business",
    text: "Add your name, logo and colour. Your business gets its own private space.",
  },
  {
    title: "Invite your team",
    text: "Give each person a role. They see only what their job needs.",
  },
  {
    title: "Run your day",
    text: "Tasks, money and meetings on one home page, ready each morning.",
  },
];

/** "02 — WHAT YOU GET": the numbered, letter-spaced label above a section title. */
function SectionLabel({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.28em] text-muted-foreground uppercase">
      <span className="size-1.5 rounded-full bg-brand" aria-hidden />0{n} — {children}
    </p>
  );
}

/** A frosted chip that floats beside the product tour (wide screens only). */
function FloatingChip({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <div
      aria-hidden
      className={cn(
        "absolute z-10 hidden items-center gap-2.5 rounded-2xl border border-white/80 bg-white/85 px-3.5 py-2.5 text-sm shadow-[0_10px_30px_rgb(60_50_30/0.14)] backdrop-blur-md lg:flex",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** The public front page. Signed-in people never see it (proxy.ts sends them to /choose). */
export default function LandingPage() {
  return (
    <div className={cn(SITE_BACKGROUND, "relative isolate overflow-hidden")}>
      {/* warm glows behind everything */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[900px]">
        <div className="absolute -top-40 left-1/2 size-[640px] -translate-x-1/2 rounded-full bg-brand opacity-25 blur-[120px]" />
        <div className="absolute top-40 -left-40 size-[420px] rounded-full bg-[#ffe9b0] opacity-60 blur-[100px]" />
        <div className="absolute top-72 -right-32 size-[420px] rounded-full bg-[#dfe7f5] opacity-70 blur-[100px]" />
      </div>

      <SiteHeader>
        <nav
          aria-label="Page"
          className="mr-2 hidden items-center gap-5 text-sm font-medium sm:flex"
        >
          <a href="#features" className="text-muted-foreground transition hover:text-foreground">
            Features
          </a>
          <a href="#how" className="text-muted-foreground transition hover:text-foreground">
            How it works
          </a>
        </nav>
        <Link
          href="/login"
          className="rounded-full px-3 py-1.5 text-sm font-semibold whitespace-nowrap transition hover:bg-black/5"
        >
          Sign in
        </Link>
        <Link
          href="/signup"
          className="rounded-full bg-primary px-4 py-1.5 text-sm font-semibold whitespace-nowrap text-primary-foreground shadow-sm transition hover:brightness-110"
        >
          Sign up
        </Link>
      </SiteHeader>

      <main className="mx-auto grid w-full max-w-[1100px] gap-24 pt-16 sm:pt-20">
        {/* the hero */}
        <section className="relative grid justify-items-center gap-6 text-center">
          <span
            aria-hidden
            className="pointer-events-none absolute -top-14 left-1/2 -z-10 -translate-x-1/2 text-[150px] leading-none font-black tracking-tighter text-[#17181c]/[0.035] select-none sm:text-[260px]"
          >
            DESK
          </span>
          <span className="flex items-center gap-2 rounded-full border border-white/80 bg-white/70 px-3.5 py-1.5 text-[11px] font-bold tracking-[0.22em] text-[#17181c] uppercase shadow-sm backdrop-blur">
            <span className="size-1.5 rounded-full bg-brand" aria-hidden />
            Business OS for small teams
          </span>
          <h1 className="max-w-[900px] text-[44px] leading-[1.02] font-extrabold tracking-[-0.03em] text-[#17181c] sm:text-7xl">
            Your whole business,
            <br />
            on{" "}
            <span className="relative inline-block">
              <span
                aria-hidden
                className="absolute inset-x-[-4px] bottom-[0.08em] -z-10 h-[0.32em] -rotate-1 rounded-full bg-brand/70"
              />
              one desk
            </span>
            <span className="text-brand">.</span>
          </h1>
          <p className="max-w-[580px] text-lg text-[#5b5e66] sm:text-xl">
            Projects, tasks, clients, invoices and payments in one place, with the right access for
            every person on your team.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-1">
            <Link
              href="/signup"
              className="group inline-flex h-12 items-center gap-2 rounded-full bg-primary px-6 font-semibold text-primary-foreground shadow-[0_8px_24px_rgb(30_58_95/0.28)] transition hover:brightness-110"
            >
              Sign up free
              <ArrowRight
                className="size-4 transition-transform group-hover:translate-x-0.5"
                aria-hidden
              />
            </Link>
            <Link
              href="/login"
              className="inline-flex h-12 items-center rounded-full border border-white/80 bg-white/75 px-6 font-semibold shadow-sm backdrop-blur transition hover:bg-white"
            >
              Sign in
            </Link>
          </div>
          <ul className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-[#5b5e66]">
            {["Free to start", "Prices in rupees", "VAT ready"].map((t) => (
              <li key={t} className="flex items-center gap-1.5">
                <Check className="size-4 text-[#1d7a52]" aria-hidden />
                {t}
              </li>
            ))}
          </ul>
        </section>

        {/* the product tour, with a few chips floating around it */}
        <section aria-label="See it in action" className="relative -mt-8">
          <div
            aria-hidden
            className="absolute inset-x-10 top-10 -z-10 h-2/3 rounded-full bg-brand opacity-20 blur-[90px]"
          />
          <FloatingChip className="top-24 -left-10 motion-safe:animate-float">
            <span className="flex size-8 items-center justify-center rounded-full bg-[#e7f6ef] text-[#1d7a52]">
              <BadgeCheck className="size-4" />
            </span>
            <span className="text-left leading-tight">
              <span className="block font-semibold">INV-0007 paid</span>
              <span className="block text-xs text-muted-foreground">LKR 120,000.00</span>
            </span>
          </FloatingChip>
          <FloatingChip className="top-56 -right-12 motion-safe:animate-float-late">
            <span className="flex size-8 items-center justify-center rounded-full bg-[#f1ebfd] text-[#6a43c7]">
              <TrendingUp className="size-4" />
            </span>
            <span className="text-left leading-tight">
              <span className="block font-semibold">Deal won</span>
              <span className="block text-xs text-muted-foreground">Island Foods · website</span>
            </span>
          </FloatingChip>
          <FloatingChip className="bottom-28 -left-14 motion-safe:animate-float-late">
            <span className="flex size-8 items-center justify-center rounded-full bg-[#fff3d6] text-[#9a6a00]">
              <Clock3 className="size-4" />
            </span>
            <span className="text-left leading-tight">
              <span className="block font-semibold">3 tasks due today</span>
              <span className="block text-xs text-muted-foreground">2 done · 1 to go</span>
            </span>
          </FloatingChip>
          <ProductTour
            scenes={[
              {
                id: "home",
                label: "Home",
                url: "onbusinessdesk.com/dashboard",
                node: <HomeScene />,
              },
              {
                id: "invoice",
                label: "Invoices",
                url: "onbusinessdesk.com/dashboard/finance/invoices/INV-0007",
                node: <InvoiceScene />,
              },
              {
                id: "calendar",
                label: "Calendar",
                url: "onbusinessdesk.com/dashboard/calendar",
                node: <CalendarScene />,
              },
            ]}
          />
        </section>

        {/* 02 — what you get */}
        <section id="features" className="grid scroll-mt-8 gap-8">
          <div className="grid gap-3">
            <SectionLabel n={2}>What you get</SectionLabel>
            <h2 className="max-w-[640px] text-3xl leading-tight font-extrabold tracking-tight text-[#17181c] sm:text-4xl">
              Everything a small team runs on, in one calm place.
            </h2>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
            {/* the big card: money */}
            <div className="relative isolate grid content-between gap-6 overflow-hidden rounded-3xl bg-[#1b1a18] p-6 text-white col-span-2 md:row-span-2">
              <div
                aria-hidden
                className="absolute -top-20 -right-20 -z-10 size-72 rounded-full bg-brand opacity-30 blur-3xl"
              />
              <div className="grid gap-3">
                <span className="flex size-10 items-center justify-center rounded-xl bg-white/10 text-brand">
                  <FileText className="size-5" aria-hidden />
                </span>
                <h3 className="text-2xl font-bold tracking-tight">Invoices, quotes and payments</h3>
                <p className="max-w-sm text-[15px] text-white/70">
                  Send a quote, turn it into an invoice, record the payment and always know who
                  still owes you, in rupees.
                </p>
              </div>
              <div aria-hidden className="grid gap-2 rounded-2xl bg-white/[0.06] p-4 text-sm">
                {[
                  ["INV-0007", "Island Foods", "Paid", "bg-[#1d7a52]/30 text-[#7fe0b3]"],
                  ["INV-0008", "Lotus Pharmacy", "Due in 5 days", "bg-brand/20 text-brand"],
                  ["INV-0009", "Kandy Crafts", "Overdue", "bg-[#c0335d]/30 text-[#ff9db8]"],
                ].map(([no, who, state, tone]) => (
                  <div key={no} className="flex items-center gap-3">
                    <span className="w-20 font-mono text-xs text-white/50">{no}</span>
                    <span className="flex-1 truncate">{who}</span>
                    <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", tone)}>
                      {state}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            {FEATURES.map(({ icon: Icon, title, text, tint }) => (
              <div
                key={title}
                className="grid content-start gap-2.5 rounded-3xl border border-white/80 bg-white/70 p-4 sm:p-5 shadow-[0_2px_10px_rgb(60_50_30/0.05)] backdrop-blur transition hover:-translate-y-0.5 hover:bg-white hover:shadow-[0_10px_30px_rgb(60_50_30/0.10)]"
              >
                <span className={cn("flex size-9 items-center justify-center rounded-xl", tint)}>
                  <Icon className="size-[18px]" aria-hidden />
                </span>
                <h3 className="font-bold">{title}</h3>
                <p className="text-sm text-muted-foreground">{text}</p>
              </div>
            ))}
            {/* access, as a wide card to close the grid */}
            <div className="grid content-start gap-2.5 rounded-3xl border border-white/80 bg-[#fff8e6] p-4 sm:p-5">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand text-[#17181c]">
                <ShieldCheck className="size-[18px]" aria-hidden />
              </span>
              <div className="grid gap-1.5">
                <h3 className="font-bold">The right access</h3>
                <p className="text-sm text-muted-foreground">
                  Each role sees only what it needs. Every business stays separate.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 03 — how it works */}
        <section id="how" className="grid scroll-mt-8 gap-8">
          <div className="grid gap-3">
            <SectionLabel n={3}>How it works</SectionLabel>
            <h2 className="text-3xl leading-tight font-extrabold tracking-tight text-[#17181c] sm:text-4xl">
              Ready in an afternoon.
            </h2>
          </div>
          <ol className="grid gap-4 md:grid-cols-3">
            {STEPS.map((step, i) => (
              <li
                key={step.title}
                className="relative isolate grid gap-2 overflow-hidden rounded-3xl border border-white/80 bg-white/70 p-6 pt-16 backdrop-blur"
              >
                <span
                  aria-hidden
                  className="absolute -top-4 right-3 -z-10 text-[110px] leading-none font-black tracking-tighter text-[#17181c]/[0.05]"
                >
                  0{i + 1}
                </span>
                <span className="absolute top-6 left-6 rounded-full border border-brand bg-white px-2.5 py-0.5 text-[11px] font-bold tracking-[0.18em] uppercase">
                  Step {i + 1}
                </span>
                <h3 className="text-lg font-bold">{step.title}</h3>
                <p className="text-sm text-muted-foreground">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* the closing call to action */}
        <section className="relative isolate grid justify-items-center gap-5 overflow-hidden rounded-[32px] bg-[#1b1a18] px-6 py-16 text-center text-white">
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
            <div className="absolute -bottom-32 left-1/2 size-[520px] -translate-x-1/2 rounded-full bg-brand opacity-30 blur-[110px]" />
            <span className="absolute -top-6 -left-4 text-[200px] leading-none font-black tracking-tighter text-white/[0.04] select-none">
              ob
            </span>
          </div>
          <h2 className="max-w-[640px] text-3xl leading-tight font-extrabold tracking-tight sm:text-5xl">
            Put your business on one desk<span className="text-brand">.</span>
          </h2>
          <p className="max-w-[480px] text-white/70">
            Start free, invite your team when you are ready.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link
              href="/signup"
              className="group inline-flex h-12 items-center gap-2 rounded-full bg-brand px-6 font-semibold text-[#17181c] transition hover:brightness-105"
            >
              Sign up free
              <ArrowRight
                className="size-4 transition-transform group-hover:translate-x-0.5"
                aria-hidden
              />
            </Link>
            <Link
              href="/join"
              className="inline-flex h-12 items-center rounded-full border border-white/20 px-6 font-semibold transition hover:bg-white/10"
            >
              I have an invitation
            </Link>
          </div>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e5e0d5] pt-6 pb-4 text-sm text-muted-foreground">
          <span>© {new Date().getFullYear()} onbusinessdesk</span>
          <span>
            Invited by your team?{" "}
            <Link href="/join" className="font-semibold text-primary hover:underline">
              Join with your invitation
            </Link>
          </span>
        </footer>
      </main>
    </div>
  );
}
