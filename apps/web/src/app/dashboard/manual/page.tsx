import type { RoleKey } from "@obd/domain";
import { ArrowDown, ArrowRight, ArrowUp } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { cn } from "@/lib/utils";
import { requireActiveOrg } from "@/server/session";

/**
 * The user manual: how to get started, what each page is for and how the pages connect.
 * Kept in step with the "onbusinessdesk user manual" doc. Plain content, no data, so it is
 * the same for everyone apart from the "your role" mark in the roles table.
 */

type Page = { name: string; href: string; text: string };
type Chapter = { id: string; n: number; title: string; lead: string; pages: Page[] };

const CHAPTERS: Chapter[] = [
  {
    id: "sales",
    n: 4,
    title: "Sales & CRM",
    lead: "Winning work: who you are talking to, what you are chasing and what you promised to do next.",
    pages: [
      {
        name: "Sales pipeline",
        href: "/dashboard/sales",
        text: "Every deal you are chasing, as a board or a list: New lead → Contacted → Proposal sent → Negotiating → Won or Lost. Drag a card to move it. From a deal, turn a lead into a client, make a quote, or start a project once it is won.",
      },
      {
        name: "Follow-ups",
        href: "/dashboard/follow-ups",
        text: "Calls, meetings, emails and visits to make by a day, linked to a deal or client and given to someone. Tick them off as you go; late ones show in red and on Home.",
      },
      {
        name: "Clients",
        href: "/dashboard/clients",
        text: "Your customers and suppliers with their contact details. A client's page shows their projects, quotes and invoices together.",
      },
    ],
  },
  {
    id: "operations",
    n: 5,
    title: "Operations",
    lead: "Where the work happens: projects, tasks, the team's calendar and time.",
    pages: [
      {
        name: "Projects",
        href: "/dashboard/projects",
        text: "One piece of client work: its tasks, people, time and money. Status is Active, On hold, Completed or Archived. Each project is billed hourly (time × rate) or at a fixed price.",
      },
      {
        name: "Tasks",
        href: "/dashboard/tasks",
        text: "Tasks live inside projects. See Assigned to me, All open or Done, as a table or as cards. Each task has a status, priority, people, a due date, an estimate, comments and a timer.",
      },
      {
        name: "Chat",
        href: "/dashboard/chat",
        text: "A general room for the whole business, a room per project, and direct messages.",
      },
      {
        name: "Calendar",
        href: "/dashboard/calendar",
        text: "Everything with a date in one place: events, task and project dates, invoices due, approved leave and holidays. Month or Agenda view; filter by kind or show only your things.",
      },
      {
        name: "Timesheets",
        href: "/dashboard/time",
        text: "Your week of logged time, day by day. Fix an entry or add time you forgot to track. Billable time on hourly projects can be turned into an invoice.",
      },
    ],
  },
  {
    id: "people",
    n: 6,
    title: "People & HR",
    lead: "Who works here, their time off, the holidays, and getting new people started.",
    pages: [
      {
        name: "Staff directory",
        href: "/dashboard/people",
        text: "Everyone in the business by department, with job title, manager, kind of job, how long they have worked here and work phone. Each person fills in their own private details (personal phone and email, address, emergency contact). Only they and HR see those; HR also keeps private notes. Roles and access stay in Team & access, so an Admin who manages access doesn't see private details unless the Owner gives them HR.",
      },
      {
        name: "Leave",
        href: "/dashboard/leave",
        text: "Ask for annual, casual, sick, unpaid or other leave, for whole days or half a day. See what is left, who is away, and the state of your requests. Your manager approves your requests (or your department's manager if you have none); HR sees and decides every request and sets allowances and the working week. Holidays the business closes on don't count.",
      },
      {
        name: "Holidays",
        href: "/dashboard/holidays",
        text: "Poya days, public and mercantile holidays and the business's own days off, by year. HR adds Sri Lanka's gazetted list in one click (choosing every public holiday, or Poya and mercantile days only), marks the days the business stays open, and adds its own. Holidays also show in the Calendar and on Home.",
      },
      {
        name: "Onboarding",
        href: "/dashboard/onboarding",
        text: "A checklist for each new person: appointment letter, EPF and ETF, accounts, meeting the team. HR changes the steps for each person and ticks theirs off; the new person sees their checklist and ticks the steps meant for them.",
      },
    ],
  },
  {
    id: "finance",
    n: 7,
    title: "Finance & accounting",
    lead: "Follows the money from the price you offer to the rupee that lands in the bank.",
    pages: [
      {
        name: "Overview",
        href: "/dashboard/finance",
        text: "Money clients owe you, what is overdue, and money in and out this month.",
      },
      {
        name: "Products & services",
        href: "/dashboard/finance/items",
        text: "The things you sell, with prices, ready to pick on quotes and invoices.",
      },
      {
        name: "Quotes",
        href: "/dashboard/finance/quotes",
        text: "Price a job, send it, mark it accepted or declined, then convert it to an invoice. Draft → Sent → Accepted or Declined.",
      },
      {
        name: "Invoices",
        href: "/dashboard/finance/invoices",
        text: "Bill a client. Issuing gives the invoice its number and PDF. Draft → Issued → Partly paid → Paid; void a mistake instead of deleting it.",
      },
      {
        name: "Payments",
        href: "/dashboard/finance/payments",
        text: "Money received against an invoice. Reverse a payment recorded by mistake.",
      },
      {
        name: "Income and Expenses",
        href: "/dashboard/finance/expenses",
        text: "Money in that isn't an invoice payment, and money out, by category. Attach the receipt to an expense.",
      },
      {
        name: "Bank statements",
        href: "/dashboard/finance/bank",
        text: "Upload your bank's CSV. Confirm the matches the app suggests, then for each other line pay an invoice, record income or an expense, or ignore it. Anything can be undone.",
      },
    ],
  },
  {
    id: "admin",
    n: 8,
    title: "Administration",
    lead: "Owners and Admins set the business up and decide who can do what.",
    pages: [
      {
        name: "Team & access",
        href: "/dashboard/members",
        text: "Everyone in the business and their role. Invite by email, link or join code; change roles; give one person an extra permission (such as HR, to see private staff details and run onboarding); disable someone who has left.",
      },
      {
        name: "Settings",
        href: "/dashboard/settings",
        text: "Business details, logo and colours, departments (rename each one, give it a manager, switch it on or off), VAT, time tracking rates, invoice templates (including the Sri Lanka VAT template), finance categories, plan and storage.",
      },
      {
        name: "Your profile",
        href: "/dashboard/profile",
        text: "Your name and photo, the businesses you belong to, and an optional birthday you choose whether to share.",
      },
    ],
  },
];

const ROLES: { key: RoleKey; name: string; sees: string; can: string }[] = [
  {
    key: "owner",
    name: "Owner",
    sees: "Everything",
    can: "Everything, including plan, billing and HR (private staff details, onboarding)",
  },
  {
    key: "admin",
    name: "Admin",
    sees: "All projects, clients, team and settings",
    can: "Run the team and settings, approve leave and set holidays. Finance and HR only if the Owner grants them",
  },
  {
    key: "finance_manager",
    name: "Finance manager",
    sees: "All finance, clients and projects",
    can: "Quotes, invoices, payments, expenses, bank statements",
  },
  {
    key: "project_manager",
    name: "Project manager",
    sees: "All projects and tasks, clients",
    can: "Create projects and tasks; draft invoices and expenses for their projects",
  },
  {
    key: "member",
    name: "Member",
    sees: "Their projects and those clients",
    can: "Work on tasks, log time, chat, ask for leave",
  },
  {
    key: "viewer",
    name: "Viewer",
    sees: "Their projects, read only",
    can: "Look, and ask for their own leave",
  },
];

const TOC = [
  { id: "start", label: "Getting started" },
  { id: "around", label: "Finding your way" },
  { id: "flow", label: "How it connects" },
  { id: "sales", label: "Sales & CRM" },
  { id: "operations", label: "Operations" },
  { id: "people", label: "People & HR" },
  { id: "finance", label: "Finance" },
  { id: "admin", label: "Administration" },
  { id: "roles", label: "Roles" },
];

function Section({
  id,
  n,
  title,
  lead,
  children,
}: {
  id: string;
  n: number;
  title: string;
  lead?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="grid scroll-mt-6 gap-3">
      <p className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.24em] text-muted-foreground uppercase">
        <span className="size-1.5 rounded-full bg-brand" aria-hidden />
        {String(n).padStart(2, "0")} — {title}
      </p>
      {lead && <p className="max-w-2xl text-[15px] text-[#3c3f47]">{lead}</p>}
      {children}
    </section>
  );
}

/** One box of the flow picture. */
function Step({
  name,
  page,
  href,
  strong,
}: {
  name: string;
  page: string;
  href: string;
  strong?: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "grid min-w-0 place-items-center rounded-xl border bg-card px-2 py-2.5 text-center transition hover:border-brand",
        strong && "border-brand bg-[#fff8e6]",
      )}
    >
      <span className="text-sm font-bold">{name}</span>
      <span className="truncate text-[11px] text-muted-foreground">{page}</span>
    </Link>
  );
}

const Right = () => (
  <ArrowRight className="size-4 shrink-0 self-center text-muted-foreground" aria-hidden />
);

export default async function ManualPage() {
  const { access } = await requireActiveOrg();

  return (
    <div className="grid w-full max-w-[1100px] gap-6">
      <PageHeader eyebrow="Help" title="User manual" />

      <div className="grid items-start gap-8 lg:grid-cols-[180px_minmax(0,1fr)]">
        <nav
          aria-label="Contents"
          className="top-6 hidden gap-1 rounded-xl border bg-card p-2 text-sm lg:sticky lg:grid"
        >
          {TOC.map((t, i) => (
            <a
              key={t.id}
              href={`#${t.id}`}
              className="rounded-lg px-2.5 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <span className="mr-1.5 text-xs tabular-nums">{String(i + 1).padStart(2, "0")}</span>
              {t.label}
            </a>
          ))}
        </nav>

        <div className="grid gap-10">
          <Section
            id="start"
            n={1}
            title="Getting started"
            lead="onbusinessdesk keeps a small business's projects, clients, sales, money and team in one place. Each business is a separate, private space; one person can belong to several."
          >
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-xl border bg-card p-4">
                <h3 className="mb-2 font-bold">Start a business</h3>
                <ol className="grid list-decimal gap-1.5 pl-5 text-sm">
                  <li>Choose Sign up free on onbusinessdesk.com and create your account.</li>
                  <li>
                    Set up the business: name, logo, brand colours and the departments you run. You
                    become its Owner.
                  </li>
                  <li>Check Settings for VAT and invoice templates before your first invoice.</li>
                  <li>Invite your team from Team.</li>
                </ol>
              </div>
              <div className="rounded-xl border bg-card p-4">
                <h3 className="mb-2 font-bold">Join a business</h3>
                <ol className="grid list-decimal gap-1.5 pl-5 text-sm">
                  <li>
                    Open the invitation link from your email, or choose Join with your invitation
                    and type your code.
                  </li>
                  <li>Sign in or create an account with the invited email address.</li>
                  <li>You land in that business with the role you were given.</li>
                </ol>
                <p className="mt-2 text-sm text-muted-foreground">
                  In more than one business? Pick one after signing in, or switch from the business
                  name at the bottom of the sidebar.
                </p>
              </div>
            </div>
          </Section>

          <Section
            id="around"
            n={2}
            title="Finding your way"
            lead="The sidebar holds every page your role can open; pages you can't use are hidden."
          >
            <ul className="grid gap-2 text-sm sm:grid-cols-2">
              {[
                [
                  "Sidebar sections",
                  "Sales & CRM, Operations, People & HR, Finance & Accounting, IT & Administration.",
                ],
                ["Collapse button", "Top of the sidebar: shrink it to icons."],
                ["Business switcher", "Bottom of the sidebar: your business and role."],
                [
                  "Profile photo",
                  "Top right: your profile, this manual, plan and billing, Dark or Light sidebar, sign out.",
                ],
                ["Running timer", "Under the profile photo while you track time; stop it there."],
                ["Chat badge", "Unread messages, next to Chat."],
              ].map(([k, v]) => (
                <li key={k} className="rounded-xl border bg-card p-3">
                  <span className="font-semibold">{k}</span>
                  <span className="block text-muted-foreground">{v}</span>
                </li>
              ))}
            </ul>
          </Section>

          <Section
            id="flow"
            n={3}
            title="How it connects"
            lead="A typical job starts as a deal and ends as money matched in the bank; along the way it becomes a project whose time can be billed. Every box opens its page."
          >
            <div className="grid gap-3 overflow-x-auto rounded-2xl border bg-[#faf7f0] p-4">
              <p className="rounded-lg bg-white/70 px-3 py-2 text-center text-sm">
                <Link href="/dashboard/clients" className="font-semibold hover:underline">
                  Clients
                </Link>
                : every deal, project, quote and invoice belongs to a client
              </p>
              <div className="grid min-w-[640px] grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr_auto_1fr] gap-2">
                <Step name="Deal" page="Sales pipeline" href="/dashboard/sales" />
                <Right />
                <Step name="Quote" page="Quotes" href="/dashboard/finance/quotes" />
                <Right />
                <Step name="Invoice" page="Invoices" href="/dashboard/finance/invoices" strong />
                <Right />
                <Step name="Payment" page="Payments" href="/dashboard/finance/payments" />
                <Right />
                <Step name="Bank match" page="Bank statements" href="/dashboard/finance/bank" />

                <span className="flex items-center justify-center gap-1 text-[11px] text-muted-foreground">
                  <ArrowDown className="size-4" aria-hidden /> when won
                </span>
                <span />
                <span />
                <span />
                <span className="flex items-center justify-center gap-1 text-[11px] text-muted-foreground">
                  <ArrowUp className="size-4" aria-hidden /> hourly time billed
                </span>
                <span />
                <span />
                <span />
                <span className="flex items-center justify-center gap-1 text-[11px] text-muted-foreground">
                  <ArrowUp className="size-4" aria-hidden /> matched
                </span>

                <Step name="Project" page="Projects" href="/dashboard/projects" />
                <Right />
                <Step name="Tasks" page="Tasks, Chat" href="/dashboard/tasks" />
                <Right />
                <Step name="Time" page="Timesheets" href="/dashboard/time" />
                <span />
                <span />
                <span />
                <Step name="Expense" page="Expenses" href="/dashboard/finance/expenses" />
              </div>
              <p className="rounded-lg bg-white/70 px-3 py-2 text-center text-sm">
                <Link href="/dashboard/calendar" className="font-semibold hover:underline">
                  Calendar
                </Link>{" "}
                and{" "}
                <Link href="/dashboard" className="font-semibold hover:underline">
                  Home
                </Link>{" "}
                gather every date: tasks and projects due, invoices due, events, approved leave
              </p>
            </div>
            <ol className="grid list-decimal gap-1.5 pl-5 text-sm">
              <li>
                Deal → Quote: price a deal from the Sales pipeline; the quote stays linked to it.
              </li>
              <li>
                Quote → Invoice: once the client accepts, convert the quote; nothing is retyped.
              </li>
              <li>
                Deal → Project → Tasks → Time: a won deal becomes a project; the team logs time on
                its tasks.
              </li>
              <li>
                Time → Invoice: on hourly projects, unbilled time becomes invoice lines. Fixed-price
                projects are invoiced for the agreed amount.
              </li>
              <li>
                Invoice → Payment → Bank: record payments as they arrive, or straight from a bank
                statement line; expenses are matched the same way.
              </li>
            </ol>
          </Section>

          {CHAPTERS.map((c) => (
            <Section key={c.id} id={c.id} n={c.n} title={c.title} lead={c.lead}>
              <div className="grid gap-3 sm:grid-cols-2">
                {c.pages.map((p) => (
                  <Link
                    key={p.name}
                    href={p.href}
                    className="group grid content-start gap-1 rounded-xl border bg-card p-4 transition hover:border-brand hover:shadow-sm"
                  >
                    <span className="flex items-center justify-between font-bold">
                      {p.name}
                      <ArrowRight
                        className="size-4 text-muted-foreground transition group-hover:translate-x-0.5"
                        aria-hidden
                      />
                    </span>
                    <span className="text-sm text-muted-foreground">{p.text}</span>
                  </Link>
                ))}
              </div>
            </Section>
          ))}

          <Section
            id="roles"
            n={9}
            title="Roles"
            lead="Each person has one role per business. “Their projects” means projects they are a member of."
          >
            <div className="overflow-x-auto rounded-xl border bg-card">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="px-4 py-2 font-semibold">Role</th>
                    <th className="px-4 py-2 font-semibold">Sees</th>
                    <th className="px-4 py-2 font-semibold">Can do</th>
                  </tr>
                </thead>
                <tbody>
                  {ROLES.map((r) => {
                    const mine = r.key === access.roleKey;
                    return (
                      <tr
                        key={r.key}
                        className={cn("border-b last:border-0", mine && "bg-[#fff8e6]")}
                      >
                        <td className="px-4 py-2.5 font-semibold whitespace-nowrap">
                          {r.name}
                          {mine && (
                            <span className="ml-2 rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold tracking-wide text-brand-foreground uppercase">
                              You
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5">{r.sees}</td>
                        <td className="px-4 py-2.5">{r.can}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-sm text-muted-foreground">
              The Owner can give one person an extra sensitive permission on Team without changing
              their whole role.
            </p>
          </Section>
        </div>
      </div>
    </div>
  );
}
