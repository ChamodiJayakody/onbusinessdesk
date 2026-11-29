import { CalendarDays, FileText, UsersRound } from "lucide-react";
import Link from "next/link";
import { SITE_BACKGROUND, SiteHeader } from "@/components/site/site-header";
import { ProductTour } from "@/components/site/product-tour";
import { CalendarScene, HomeScene, InvoiceScene } from "@/components/site/tour-scenes";
import { Button } from "@/components/ui/button";

const FEATURES = [
  {
    icon: FileText,
    title: "Invoices and payments",
    text: "Send invoices, record payments and see who still owes you, all in rupees.",
  },
  {
    icon: CalendarDays,
    title: "Projects, tasks and dates",
    text: "Know what is due today and what is running late, for you and your team.",
  },
  {
    icon: UsersRound,
    title: "The right access for everyone",
    text: "Each person sees only what their role needs. Every business stays separate.",
  },
];

/** The public front page. Signed-in people never see it (proxy.ts sends them to /choose). */
export default function LandingPage() {
  return (
    <div className={SITE_BACKGROUND}>
      <SiteHeader>
        <Button asChild variant="outline" size="sm">
          <Link href="/login">Sign in</Link>
        </Button>
        <Button asChild size="sm">
          <Link href="/login?mode=signup">Sign up</Link>
        </Button>
      </SiteHeader>

      <main className="mx-auto grid w-full max-w-[1100px] gap-12 pt-14">
        <section className="mx-auto grid max-w-[680px] justify-items-center gap-5 text-center">
          <span className="rounded-md border border-[#c9d2fb] bg-[#e4e9ff] px-2.5 py-1 text-xs font-bold tracking-[0.08em] text-[#3d4fd1] uppercase">
            Business OS for small teams
          </span>
          <h1 className="text-[40px] leading-[1.1] font-extrabold tracking-tight sm:text-5xl">
            Your whole business,
            <br />
            on <span className="text-primary">one desk.</span>
          </h1>
          <p className="max-w-[560px] text-lg text-muted-foreground">
            Projects, tasks, clients, invoices and payments in one place, with the right access for
            every person on your team.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button asChild size="lg">
              <Link href="/login?mode=signup">Sign up free</Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/login">Sign in</Link>
            </Button>
          </div>
        </section>

        <ProductTour
          scenes={[
            { id: "home", label: "Home", url: "onbusinessdesk.com/dashboard", node: <HomeScene /> },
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

        <section className="grid gap-4 sm:grid-cols-3" aria-label="What you get">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <div key={title} className="grid gap-2 rounded-lg border bg-card p-4">
              <span className="flex size-9 items-center justify-center rounded-md bg-secondary text-primary">
                <Icon className="size-[18px]" aria-hidden />
              </span>
              <h2 className="font-bold">{title}</h2>
              <p className="text-sm text-muted-foreground">{text}</p>
            </div>
          ))}
        </section>

        <footer className="pb-4 text-center text-sm text-muted-foreground">
          Invited by your team?{" "}
          <Link href="/join" className="font-semibold text-primary hover:underline">
            Join with your invitation
          </Link>
        </footer>
      </main>
    </div>
  );
}
