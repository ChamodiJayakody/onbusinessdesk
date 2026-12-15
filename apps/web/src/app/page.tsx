import {
  ArrowRight,
  BadgeCheck,
  CalendarDays,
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
import { SitePage, SiteHeader } from "@/components/site/site-header";
import { ProductTour } from "@/components/site/product-tour";
import { CalendarScene, HomeScene, InvoiceScene } from "@/components/site/tour-scenes";
import { CARD_GRID } from "@/components/site/grid-lines";
import { cn } from "@/lib/cn";
import { createClient } from "@/lib/supabase/server";

/** The smaller features, each with its own glow colour. */
const FEATURES = [
  {
    icon: SquareKanban,
    title: "Projects and tasks",
    text: "Tables, cards and boards. See what is due today and what is running late.",
    tint: "bg-[#60a5fa]/12 text-[#2563eb]",
  },
  {
    icon: Clock3,
    title: "Time and billing",
    text: "Track time on tasks and bill by the hour, or agree a fixed price.",
    tint: "bg-[#34d399]/12 text-[#059669]",
  },
  {
    icon: CalendarDays,
    title: "Calendar",
    text: "Meetings, visits, due dates and leave together, with invites for the team.",
    tint: "bg-[#fb923c]/12 text-[#ea580c]",
  },
  {
    icon: TrendingUp,
    title: "Sales pipeline",
    text: "Follow every deal from first call to won, then turn it into a quote.",
    tint: "bg-[#a78bfa]/12 text-[#7c3aed]",
  },
  {
    icon: Receipt,
    title: "Expenses and receipts",
    text: "Snap the receipt, file the expense and keep VAT in order.",
    tint: "bg-[#fbbf24]/12 text-[#b45309]",
  },
  {
    icon: TreePalm,
    title: "Leave",
    text: "Ask for leave, approve it in a click, and see who is away this week.",
    tint: "bg-[#2dd4bf]/12 text-[#0d9488]",
  },
  {
    icon: MessagesSquare,
    title: "Team chat",
    text: "Talk about the work right where the work is. No extra app needed.",
    tint: "bg-[#f472b6]/12 text-[#db2777]",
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

const GRID = CARD_GRID;
const SHADOW = "shadow-[0_1px_2px_rgb(23_24_28/0.04),0_10px_30px_rgb(23_24_28/0.07)]";

/**
 * The one card style of the page: white, a faint grid lined up with the page's "+" marks, a soft
 * shadow. `tone` a light tint for the odd card that should stand out. Lifting cards grow their
 * shadow but don't move, which would shift their grid off the marks.
 */
function GridCard({
  className,
  tone = "white",
  lift = false,
  children,
}: {
  className?: string;
  tone?: "white" | "warm";
  lift?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      data-reveal
      className={cn(
        "relative isolate overflow-hidden rounded-3xl border",
        GRID,
        SHADOW,
        tone === "warm" ? "border-[#f3d9a8] bg-[#fffaf0]" : "border-[#e7e3dc] bg-white",
        lift && "hover:shadow-[0_2px_4px_rgb(23_24_28/0.05),0_18px_40px_rgb(23_24_28/0.11)]",
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * The label above each part of the page: a small white pill. The opening has no number;
 * the sections after it count from 01.
 */
function Label({ n, children }: { n?: number; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2.5 rounded-full border border-[#e7e3dc] bg-white px-3.5 py-1.5 text-[11px] font-bold tracking-[0.22em] text-[#3c3f47] uppercase shadow-sm">
      {n === undefined ? (
        <span className="size-1.5 rounded-full bg-[#fb923c]" aria-hidden />
      ) : (
        <>
          <span className="text-[#ea580c] tabular-nums">{String(n).padStart(2, "0")}</span>
          <span className="h-3 w-px bg-black/10" aria-hidden />
        </>
      )}
      {children}
    </span>
  );
}

/** A section heading: the label and the title under it. */
function Heading({
  n,
  label,
  id,
  center,
  children,
}: {
  n: number;
  label: string;
  id?: string;
  center?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn("grid justify-items-start gap-3", center && "justify-items-center text-center")}
    >
      <Label n={n}>{label}</Label>
      <h2
        id={id}
        className="max-w-[640px] text-3xl leading-tight font-extrabold tracking-tight text-[#17181c] sm:text-4xl"
      >
        {children}
      </h2>
    </div>
  );
}

/** A white chip that floats beside the product tour (wide screens only). */
function FloatingChip({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <div
      aria-hidden
      className={cn(
        "absolute z-10 hidden items-center gap-2.5 rounded-2xl border border-[#e7e3dc] bg-white px-3.5 py-2.5 text-sm text-[#17181c] shadow-[0_14px_40px_rgb(23_24_28/0.14)] lg:flex",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Is someone signed in? The front page then offers "Go to my desk" instead of sign in / sign up. */
async function isSignedIn() {
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    return Boolean(data?.claims?.sub);
  } catch {
    return false;
  }
}

/** The main button for a signed-in visitor: back into their business. */
function DeskButton({ big = false }: { big?: boolean }) {
  return (
    <CinderLatchLink
      href="/dashboard"
      className={big ? "group px-7" : "group rounded-full px-4 py-2 text-sm whitespace-nowrap"}
    >
      Go to my desk
      <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
    </CinderLatchLink>
  );
}

/** The public front page. Signed-in people see it too, with "Go to my desk" in place of sign in / sign up. */
export default async function LandingPage() {
  const signedIn = await isSignedIn();
  return (
    <SitePage>
      <SiteHeader>
        <nav
          aria-label="Page"
          className="mr-2 hidden items-center gap-5 text-sm font-medium sm:flex"
        >
          <a href="#features" className="text-[#5b5e66] transition hover:text-[#17181c]">
            Features
          </a>
          <a href="#how" className="text-[#5b5e66] transition hover:text-[#17181c]">
            How it works
          </a>
        </nav>
        {signedIn ? (
          <DeskButton />
        ) : (
          <>
            <Link
              href="/login"
              className="rounded-full px-3.5 py-2 text-sm font-semibold whitespace-nowrap text-[#3c3f47] transition hover:bg-black/5"
            >
              Sign in
            </Link>
            <CinderLatchLink
              href="/signup"
              className="rounded-full px-4 py-2 text-sm whitespace-nowrap"
            >
              Sign up
            </CinderLatchLink>
          </>
        )}
      </SiteHeader>

      <main className="mx-auto grid w-full max-w-[1100px] gap-24 pt-10 sm:pt-14">
        {/* the opening */}
        <GridCard className="rounded-[32px]">
          <section className="relative grid justify-items-center gap-7 px-5 py-16 text-center sm:py-20">
            <span
              aria-hidden
              className="pointer-events-none absolute top-2 left-1/2 -z-10 -translate-x-1/2 bg-gradient-to-b from-black/[0.05] to-transparent bg-clip-text text-[150px] leading-none font-black tracking-tighter text-transparent select-none sm:text-[280px]"
            >
              DESK
            </span>
            <span className="justify-self-center">
              <Label>Business OS for small teams</Label>
            </span>
            <h1 className="max-w-[920px] text-[46px] leading-[1.02] font-extrabold tracking-[-0.035em] text-[#17181c] sm:text-[80px]">
              Your whole business,
              <br />
              on{" "}
              <span className="bg-gradient-to-r from-[#fbbf24] via-[#fb923c] to-[#f43f5e] bg-clip-text text-transparent">
                one desk
              </span>
              <span className="text-[#fb923c]">.</span>
            </h1>
            <p className="max-w-[600px] text-lg text-[#5b5e66] sm:text-xl">
              Projects, tasks, clients, invoices and payments in one place, with the right access
              for every person on your team.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-1">
              {signedIn ? (
                <DeskButton big />
              ) : (
                <>
                  <CinderLatchLink href="/signup" className="group px-7">
                    Sign up free
                    <ArrowRight
                      className="size-4 transition-transform group-hover:translate-x-0.5"
                      aria-hidden
                    />
                  </CinderLatchLink>
                  <Link
                    href="/login"
                    className="inline-flex items-center rounded-[18px] border border-[#dcd7cf] bg-white px-7 py-3.5 text-[1.05rem] font-medium text-[#17181c] shadow-sm transition hover:bg-black/5"
                  >
                    Sign in
                  </Link>
                </>
              )}
            </div>
          </section>
        </GridCard>

        {/* 01 — the product tour, with a few chips floating around it */}
        <section aria-labelledby="see-it" className="grid gap-8">
          <Heading n={1} label="See it work" id="see-it" center>
            One morning view for the whole team.
          </Heading>
          <div className="relative">
            <FloatingChip className="top-24 -left-10 motion-safe:animate-float">
              <span className="flex size-8 items-center justify-center rounded-full bg-[#34d399]/15 text-[#059669]">
                <BadgeCheck className="size-4" />
              </span>
              <span className="text-left leading-tight">
                <span className="block font-semibold">INV-0007 paid</span>
                <span className="block text-xs text-[#5b5e66]">LKR 120,000.00</span>
              </span>
            </FloatingChip>
            <FloatingChip className="top-56 -right-12 motion-safe:animate-float-late">
              <span className="flex size-8 items-center justify-center rounded-full bg-[#a78bfa]/15 text-[#7c3aed]">
                <TrendingUp className="size-4" />
              </span>
              <span className="text-left leading-tight">
                <span className="block font-semibold">Deal won</span>
                <span className="block text-xs text-[#5b5e66]">Island Foods · website</span>
              </span>
            </FloatingChip>
            <FloatingChip className="bottom-24 -left-14 motion-safe:animate-float-late">
              <span className="flex size-8 items-center justify-center rounded-full bg-[#fbbf24]/15 text-[#b45309]">
                <Clock3 className="size-4" />
              </span>
              <span className="text-left leading-tight">
                <span className="block font-semibold">3 tasks due today</span>
                <span className="block text-xs text-[#5b5e66]">2 done · 1 to go</span>
              </span>
            </FloatingChip>
            <GridCard className="p-3 sm:p-5">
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
            </GridCard>
          </div>
        </section>

        {/* 02 — what you get */}
        <section id="features" className="grid scroll-mt-24 gap-8">
          <Heading n={2} label="What you get">
            Everything a small team runs on, in one calm place.
          </Heading>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
            {/* the big card: money */}
            <GridCard className="col-span-2 md:row-span-2">
              <div className="grid h-full content-between gap-6 p-6">
                <div className="grid gap-3">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-[#fbbf24]/15 text-[#b45309]">
                    <FileText className="size-5" aria-hidden />
                  </span>
                  <h3 className="text-2xl font-bold tracking-tight text-[#17181c]">
                    Invoices, quotes and payments
                  </h3>
                  <p className="max-w-sm text-[15px] text-[#5b5e66]">
                    Send a quote, turn it into an invoice, record the payment and always know who
                    still owes you, in rupees.
                  </p>
                </div>
                <div
                  aria-hidden
                  className="grid gap-2.5 rounded-2xl border border-[#ece8e1] bg-white p-4 text-sm text-[#3c3f47] shadow-sm"
                >
                  {[
                    ["INV-0007", "Island Foods", "Paid", "bg-[#34d399]/15 text-[#059669]"],
                    [
                      "INV-0008",
                      "Lotus Pharmacy",
                      "Due in 5 days",
                      "bg-[#fbbf24]/15 text-[#b45309]",
                    ],
                    ["INV-0009", "Kandy Crafts", "Overdue", "bg-[#f43f5e]/15 text-[#e11d48]"],
                  ].map(([no, who, state, tone]) => (
                    <div key={no} className="flex items-center gap-3">
                      <span className="w-20 font-mono text-xs text-[#6f727a]">{no}</span>
                      <span className="flex-1 truncate">{who}</span>
                      <span
                        className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", tone)}
                      >
                        {state}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </GridCard>
            {FEATURES.map(({ icon: Icon, title, text, tint }) => (
              <GridCard key={title} lift>
                <div className="grid content-start gap-2.5 p-4 sm:p-5">
                  <span className={cn("flex size-9 items-center justify-center rounded-xl", tint)}>
                    <Icon className="size-[18px]" aria-hidden />
                  </span>
                  <h3 className="font-bold text-[#17181c]">{title}</h3>
                  <p className="text-sm text-[#5b5e66]">{text}</p>
                </div>
              </GridCard>
            ))}
            <GridCard tone="warm" lift>
              <div className="grid content-start gap-2.5 p-4 sm:p-5">
                <span className="flex size-9 items-center justify-center rounded-xl bg-[#fbbf24] text-[#1b1206]">
                  <ShieldCheck className="size-[18px]" aria-hidden />
                </span>
                <h3 className="font-bold text-[#17181c]">The right access</h3>
                <p className="text-sm text-[#5b5e66]">
                  Each role sees only what it needs. Every business stays separate.
                </p>
              </div>
            </GridCard>
          </div>
        </section>

        {/* 03 — made for here */}
        <section aria-labelledby="local" className="grid gap-8">
          <Heading n={3} label="Made for Sri Lanka" id="local">
            Built for how business works here.
          </Heading>
          <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
            {LOCAL.map(({ icon: Icon, title, text }) => (
              <li key={title}>
                <GridCard lift className="h-full">
                  <div className="grid content-start gap-2 p-6">
                    <Icon className="size-5 text-[#ea580c]" aria-hidden />
                    <h3 className="font-bold text-[#17181c]">{title}</h3>
                    <p className="text-sm text-[#5b5e66]">{text}</p>
                  </div>
                </GridCard>
              </li>
            ))}
          </ul>
        </section>

        {/* 04 — how it works */}
        <section id="how" className="grid scroll-mt-24 gap-8">
          <Heading n={4} label="How it works">
            Ready in an afternoon.
          </Heading>
          <ol className="grid gap-4 md:grid-cols-3">
            {STEPS.map((step, i) => (
              <li key={step.title}>
                <GridCard lift className="h-full">
                  <div className="relative isolate grid gap-2 p-6 pt-16">
                    <span
                      aria-hidden
                      className="absolute -top-4 right-3 -z-10 bg-gradient-to-b from-black/[0.06] to-transparent bg-clip-text text-[110px] leading-none font-black tracking-tighter text-transparent"
                    >
                      0{i + 1}
                    </span>
                    <span className="absolute top-6 left-6 rounded-full border border-[#fb923c]/50 bg-white px-2.5 py-0.5 text-[11px] font-bold tracking-[0.18em] text-[#ea580c] uppercase">
                      Step {i + 1}
                    </span>
                    <h3 className="text-lg font-bold text-[#17181c]">{step.title}</h3>
                    <p className="text-sm text-[#5b5e66]">{step.text}</p>
                  </div>
                </GridCard>
              </li>
            ))}
          </ol>
        </section>

        {/* the closing call to action */}
        <GridCard className="rounded-[32px]">
          <section className="grid justify-items-center gap-5 px-6 py-16 text-center">
            <h2 className="max-w-[640px] text-3xl leading-tight font-extrabold tracking-tight text-[#17181c] sm:text-5xl">
              Put your business on one desk<span className="text-[#fb923c]">.</span>
            </h2>
            <p className="max-w-[480px] text-[#5b5e66]">
              Start free, invite your team when you are ready.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              {signedIn ? (
                <DeskButton big />
              ) : (
                <CinderLatchLink href="/signup" className="group px-7">
                  Sign up free
                  <ArrowRight
                    className="size-4 transition-transform group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </CinderLatchLink>
              )}
              <Link
                href="/join"
                className="inline-flex items-center rounded-[18px] border border-[#dcd7cf] bg-white px-7 py-3.5 text-[1.05rem] font-medium text-[#17181c] shadow-sm transition hover:bg-black/5"
              >
                I have an invitation
              </Link>
            </div>
            <p className="flex items-center gap-1.5 text-xs text-[#6f727a]">
              <Landmark className="size-3.5" aria-hidden /> Each business&apos;s data is kept
              separate from every other.
            </p>
          </section>
        </GridCard>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e7e3dc] pt-6 pb-4 text-sm text-[#6f727a]">
          <span>© {new Date().getFullYear()} onbusinessdesk</span>
          <span>
            Invited by your team?{" "}
            <Link href="/join" className="font-semibold text-[#b45309] hover:underline">
              Join with your invitation
            </Link>
          </span>
        </footer>
      </main>
    </SitePage>
  );
}
