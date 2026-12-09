import {
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  Check,
  Clock3,
  FileSpreadsheet,
  FileText,
  Landmark,
  MessagesSquare,
  Receipt,
  ShieldCheck,
  SquareKanban,
  TrendingUp,
  TreePalm,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { CinderLatchLink } from "@/components/buttons/cinder-latch-link";
import { EmberPage, SiteHeader } from "@/components/site/site-header";
import { ProductTour } from "@/components/site/product-tour";
import { CalendarScene, HomeScene, InvoiceScene } from "@/components/site/tour-scenes";
import { cn } from "@/lib/cn";

/** The smaller features, each with its own glow colour. */
const FEATURES = [
  {
    icon: SquareKanban,
    title: "Projects and tasks",
    text: "Tables, cards and boards. See what is due today and what is running late.",
    tint: "bg-[#60a5fa]/12 text-[#93c5fd]",
  },
  {
    icon: Clock3,
    title: "Time and billing",
    text: "Track time on tasks and bill by the hour, or agree a fixed price.",
    tint: "bg-[#34d399]/12 text-[#6ee7b7]",
  },
  {
    icon: CalendarDays,
    title: "Calendar",
    text: "Meetings, visits, due dates and leave together, with invites for the team.",
    tint: "bg-[#fb923c]/12 text-[#fdba74]",
  },
  {
    icon: TrendingUp,
    title: "Sales pipeline",
    text: "Follow every deal from first call to won, then turn it into a quote.",
    tint: "bg-[#a78bfa]/12 text-[#c4b5fd]",
  },
  {
    icon: Receipt,
    title: "Expenses and receipts",
    text: "Snap the receipt, file the expense and keep VAT in order.",
    tint: "bg-[#fbbf24]/12 text-[#fcd34d]",
  },
  {
    icon: TreePalm,
    title: "Leave",
    text: "Ask for leave, approve it in a click, and see who is away this week.",
    tint: "bg-[#2dd4bf]/12 text-[#5eead4]",
  },
  {
    icon: MessagesSquare,
    title: "Team chat",
    text: "Talk about the work right where the work is. No extra app needed.",
    tint: "bg-[#f472b6]/12 text-[#f9a8d4]",
  },
];

/** Things built for how business works in Sri Lanka. */
const LOCAL = [
  {
    icon: Wallet,
    title: "Rupees first",
    text: "Every amount in LKR, the way your clients and accountant read it.",
  },
  {
    icon: FileText,
    title: "VAT-ready invoices",
    text: "A Sri Lanka VAT invoice template with your VAT number and the tax shown.",
  },
  {
    icon: TreePalm,
    title: "Saturday half days",
    text: "Leave counts Saturday mornings if that is how your week works.",
  },
  {
    icon: FileSpreadsheet,
    title: "Your bank's statement",
    text: "Upload the CSV from your bank and match each line in a click.",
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

/** "02 — WHAT YOU GET": the numbered, letter-spaced label above each part of the page. */
function SectionLabel({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.28em] text-[#c9b8a6] uppercase">
      <span className="size-1.5 rounded-full bg-[#fb923c] shadow-[0_0_10px_#fb923c]" aria-hidden />
      {String(n).padStart(2, "0")} — {children}
    </p>
  );
}

/** A glass card on the dark background. */
const GLASS =
  "rounded-3xl border border-white/10 bg-white/[0.04] backdrop-blur-sm transition hover:border-white/20 hover:bg-white/[0.07]";

/** A dark glass chip that floats beside the product tour (wide screens only). */
function FloatingChip({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <div
      aria-hidden
      className={cn(
        "absolute z-10 hidden items-center gap-2.5 rounded-2xl border border-white/10 bg-[#1c1512]/85 px-3.5 py-2.5 text-sm text-neutral-100 shadow-[0_14px_40px_rgb(0_0_0/0.45)] backdrop-blur-md lg:flex",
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
    <EmberPage>
      <SiteHeader>
        <nav
          aria-label="Page"
          className="mr-2 hidden items-center gap-5 text-sm font-medium sm:flex"
        >
          <a href="#features" className="text-neutral-400 transition hover:text-neutral-100">
            Features
          </a>
          <a href="#how" className="text-neutral-400 transition hover:text-neutral-100">
            How it works
          </a>
        </nav>
        <Link
          href="/login"
          className="rounded-[14px] px-3 py-2 text-sm font-semibold whitespace-nowrap text-neutral-200 transition hover:bg-white/10"
        >
          Sign in
        </Link>
        <CinderLatchLink
          href="/signup"
          className="rounded-[14px] px-4 py-2 text-sm whitespace-nowrap"
        >
          Sign up
        </CinderLatchLink>
      </SiteHeader>

      <main className="mx-auto grid w-full max-w-[1100px] gap-28 pt-16 sm:pt-24">
        {/* 01 — the hero */}
        <section className="relative grid justify-items-center gap-7 text-center">
          <span
            aria-hidden
            className="pointer-events-none absolute -top-16 left-1/2 -z-10 -translate-x-1/2 bg-gradient-to-b from-white/[0.045] to-transparent bg-clip-text text-[150px] leading-none font-black tracking-tighter text-transparent select-none sm:text-[280px]"
          >
            DESK
          </span>
          <span className="flex items-center gap-2.5 rounded-full border border-white/10 bg-white/[0.05] px-4 py-1.5 text-[11px] font-bold tracking-[0.24em] text-[#e9d8c6] uppercase backdrop-blur">
            <span className="text-[#fb923c]">01</span>
            <span className="h-3 w-px bg-white/15" aria-hidden />
            Business OS for small teams
          </span>
          <h1 className="max-w-[920px] text-[46px] leading-[1.02] font-extrabold tracking-[-0.035em] text-neutral-50 sm:text-[80px]">
            Your whole business,
            <br />
            on{" "}
            <span className="bg-gradient-to-r from-[#fbbf24] via-[#fb923c] to-[#f43f5e] bg-clip-text text-transparent">
              one desk
            </span>
            <span className="text-[#fb923c]">.</span>
          </h1>
          <p className="max-w-[600px] text-lg text-neutral-400 sm:text-xl">
            Projects, tasks, clients, invoices and payments in one place, with the right access for
            every person on your team.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-1">
            <CinderLatchLink href="/signup" className="group px-7">
              Sign up free
              <ArrowRight
                className="size-4 transition-transform group-hover:translate-x-0.5"
                aria-hidden
              />
            </CinderLatchLink>
            <Link
              href="/login"
              className="inline-flex items-center rounded-[18px] border border-white/15 bg-white/[0.04] px-7 py-3.5 text-[1.05rem] font-medium text-neutral-100 backdrop-blur transition hover:bg-white/10"
            >
              Sign in
            </Link>
          </div>
          <ul className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-neutral-400">
            {["Free to start", "Prices in rupees", "VAT ready"].map((t) => (
              <li key={t} className="flex items-center gap-1.5">
                <Check className="size-4 text-[#fbbf24]" aria-hidden />
                {t}
              </li>
            ))}
          </ul>
        </section>

        {/* 02 — the product tour, with a few chips floating around it */}
        <section aria-labelledby="see-it" className="relative grid gap-8">
          <div className="grid justify-items-center gap-3 text-center">
            <SectionLabel n={2}>See it work</SectionLabel>
            <h2
              id="see-it"
              className="text-3xl font-extrabold tracking-tight text-neutral-50 sm:text-4xl"
            >
              One morning view for the whole team.
            </h2>
          </div>
          <div className="relative">
            <div
              aria-hidden
              className="absolute inset-x-6 top-16 -z-10 h-3/4 rounded-full bg-[#fb923c] opacity-25 blur-[100px]"
            />
            <FloatingChip className="top-24 -left-10 motion-safe:animate-float">
              <span className="flex size-8 items-center justify-center rounded-full bg-[#34d399]/15 text-[#6ee7b7]">
                <BadgeCheck className="size-4" />
              </span>
              <span className="text-left leading-tight">
                <span className="block font-semibold">INV-0007 paid</span>
                <span className="block text-xs text-neutral-400">LKR 120,000.00</span>
              </span>
            </FloatingChip>
            <FloatingChip className="top-56 -right-12 motion-safe:animate-float-late">
              <span className="flex size-8 items-center justify-center rounded-full bg-[#a78bfa]/15 text-[#c4b5fd]">
                <TrendingUp className="size-4" />
              </span>
              <span className="text-left leading-tight">
                <span className="block font-semibold">Deal won</span>
                <span className="block text-xs text-neutral-400">Island Foods · website</span>
              </span>
            </FloatingChip>
            <FloatingChip className="bottom-28 -left-14 motion-safe:animate-float-late">
              <span className="flex size-8 items-center justify-center rounded-full bg-[#fbbf24]/15 text-[#fcd34d]">
                <Clock3 className="size-4" />
              </span>
              <span className="text-left leading-tight">
                <span className="block font-semibold">3 tasks due today</span>
                <span className="block text-xs text-neutral-400">2 done · 1 to go</span>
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
          </div>
        </section>

        {/* 03 — what you get */}
        <section id="features" className="grid scroll-mt-8 gap-8">
          <div className="grid gap-3">
            <SectionLabel n={3}>What you get</SectionLabel>
            <h2 className="max-w-[640px] text-3xl leading-tight font-extrabold tracking-tight text-neutral-50 sm:text-4xl">
              Everything a small team runs on, in one calm place.
            </h2>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
            {/* the big card: money */}
            <div className="relative isolate col-span-2 grid content-between gap-6 overflow-hidden rounded-3xl border border-[#fb923c]/25 bg-gradient-to-br from-[#2a1912] to-[#140e0b] p-6 md:row-span-2">
              <div
                aria-hidden
                className="absolute -top-24 -right-16 -z-10 size-80 rounded-full bg-[#fb923c] opacity-25 blur-3xl"
              />
              <div className="grid gap-3">
                <span className="flex size-10 items-center justify-center rounded-xl bg-[#fbbf24]/15 text-[#fcd34d]">
                  <FileText className="size-5" aria-hidden />
                </span>
                <h3 className="text-2xl font-bold tracking-tight text-neutral-50">
                  Invoices, quotes and payments
                </h3>
                <p className="max-w-sm text-[15px] text-neutral-400">
                  Send a quote, turn it into an invoice, record the payment and always know who
                  still owes you, in rupees.
                </p>
              </div>
              <div
                aria-hidden
                className="grid gap-2.5 rounded-2xl border border-white/10 bg-black/25 p-4 text-sm text-neutral-200"
              >
                {[
                  ["INV-0007", "Island Foods", "Paid", "bg-[#34d399]/15 text-[#6ee7b7]"],
                  ["INV-0008", "Lotus Pharmacy", "Due in 5 days", "bg-[#fbbf24]/15 text-[#fcd34d]"],
                  ["INV-0009", "Kandy Crafts", "Overdue", "bg-[#f43f5e]/15 text-[#fda4af]"],
                ].map(([no, who, state, tone]) => (
                  <div key={no} className="flex items-center gap-3">
                    <span className="w-20 font-mono text-xs text-neutral-500">{no}</span>
                    <span className="flex-1 truncate">{who}</span>
                    <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", tone)}>
                      {state}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            {FEATURES.map(({ icon: Icon, title, text, tint }) => (
              <div key={title} className={cn(GLASS, "grid content-start gap-2.5 p-4 sm:p-5")}>
                <span className={cn("flex size-9 items-center justify-center rounded-xl", tint)}>
                  <Icon className="size-[18px]" aria-hidden />
                </span>
                <h3 className="font-bold text-neutral-100">{title}</h3>
                <p className="text-sm text-neutral-400">{text}</p>
              </div>
            ))}
            <div className="grid content-start gap-2.5 rounded-3xl border border-[#fbbf24]/25 bg-[#fbbf24]/[0.07] p-4 sm:p-5">
              <span className="flex size-9 items-center justify-center rounded-xl bg-[#fbbf24] text-[#1b1206]">
                <ShieldCheck className="size-[18px]" aria-hidden />
              </span>
              <h3 className="font-bold text-neutral-100">The right access</h3>
              <p className="text-sm text-neutral-400">
                Each role sees only what it needs. Every business stays separate.
              </p>
            </div>
          </div>
        </section>

        {/* 04 — made for here */}
        <section aria-labelledby="local" className="grid gap-8">
          <div className="grid gap-3">
            <SectionLabel n={4}>Made for Sri Lanka</SectionLabel>
            <h2
              id="local"
              className="max-w-[640px] text-3xl leading-tight font-extrabold tracking-tight text-neutral-50 sm:text-4xl"
            >
              Built for how business works here.
            </h2>
          </div>
          <ul className="grid gap-px overflow-hidden rounded-3xl border border-white/10 bg-white/10 sm:grid-cols-2 lg:grid-cols-4">
            {LOCAL.map(({ icon: Icon, title, text }) => (
              <li key={title} className="grid content-start gap-2 bg-[#120d0b]/90 p-6">
                <Icon className="size-5 text-[#fb923c]" aria-hidden />
                <h3 className="font-bold text-neutral-100">{title}</h3>
                <p className="text-sm text-neutral-400">{text}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* 05 — how it works */}
        <section id="how" className="grid scroll-mt-8 gap-8">
          <div className="grid gap-3">
            <SectionLabel n={5}>How it works</SectionLabel>
            <h2 className="text-3xl leading-tight font-extrabold tracking-tight text-neutral-50 sm:text-4xl">
              Ready in an afternoon.
            </h2>
          </div>
          <ol className="grid gap-4 md:grid-cols-3">
            {STEPS.map((step, i) => (
              <li
                key={step.title}
                className={cn(GLASS, "relative isolate grid gap-2 overflow-hidden p-6 pt-16")}
              >
                <span
                  aria-hidden
                  className="absolute -top-4 right-3 -z-10 bg-gradient-to-b from-white/[0.09] to-transparent bg-clip-text text-[110px] leading-none font-black tracking-tighter text-transparent"
                >
                  0{i + 1}
                </span>
                <span className="absolute top-6 left-6 rounded-full border border-[#fb923c]/50 px-2.5 py-0.5 text-[11px] font-bold tracking-[0.18em] text-[#fdba74] uppercase">
                  Step {i + 1}
                </span>
                <h3 className="text-lg font-bold text-neutral-100">{step.title}</h3>
                <p className="text-sm text-neutral-400">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* the closing call to action */}
        <section className="relative isolate grid justify-items-center gap-5 overflow-hidden rounded-[32px] border border-white/10 bg-white/[0.03] px-6 py-16 text-center">
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
            <div className="absolute -bottom-40 left-1/2 size-[560px] -translate-x-1/2 rounded-full bg-[#f43f5e] opacity-20 blur-[110px]" />
            <div className="absolute -bottom-24 left-1/3 size-[380px] rounded-full bg-[#fbbf24] opacity-20 blur-[100px]" />
          </div>
          <h2 className="max-w-[640px] text-3xl leading-tight font-extrabold tracking-tight text-neutral-50 sm:text-5xl">
            Put your business on one desk<span className="text-[#fb923c]">.</span>
          </h2>
          <p className="max-w-[480px] text-neutral-400">
            Start free, invite your team when you are ready.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <CinderLatchLink href="/signup" className="group px-7">
              Sign up free
              <ArrowRight
                className="size-4 transition-transform group-hover:translate-x-0.5"
                aria-hidden
              />
            </CinderLatchLink>
            <Link
              href="/join"
              className="inline-flex items-center rounded-[18px] border border-white/15 px-7 py-3.5 text-[1.05rem] font-medium text-neutral-100 transition hover:bg-white/10"
            >
              I have an invitation
            </Link>
          </div>
          <p className="flex items-center gap-1.5 text-xs text-neutral-500">
            <Landmark className="size-3.5" aria-hidden /> Each business&apos;s data is kept separate
            from every other.
          </p>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-6 pb-4 text-sm text-neutral-500">
          <span>© {new Date().getFullYear()} onbusinessdesk</span>
          <span>
            Invited by your team?{" "}
            <Link href="/join" className="font-semibold text-[#fbbf24] hover:underline">
              Join with your invitation
            </Link>
          </span>
        </footer>
      </main>
    </EmberPage>
  );
}
