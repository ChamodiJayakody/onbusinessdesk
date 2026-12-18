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
    id: "everyday",
    n: 4,
    title: "Everyday",
    lead: "The pages everyone uses, whatever their role.",
    pages: [
      {
        name: "Home",
        href: "/dashboard",
        text: "What needs you today: the most urgent thing first (overdue invoices, stock running out, late tasks, leave to approve), a few key numbers, today's meetings, and who is away. The New button creates a sale, invoice, project, expense or client from anywhere.",
      },
      {
        name: "My space",
        href: "/dashboard/my-space",
        text: "Your private to-do list and notes. Nobody else can see them, not even the Owner. Team work belongs in Tasks.",
      },
      {
        name: "Chat",
        href: "/dashboard/chat",
        text: "A room for the whole business, a room per project, groups, and direct messages. Owners, Admins and managers can make a group with any people (New group) and rename it, add or remove people, or delete it; the Owner can see every group. New messages appear within a few seconds; the red count beside Chat shows unread ones.",
      },
      {
        name: "Calendar",
        href: "/dashboard/calendar",
        text: "Everything with a date: events, task and project dates, invoices due, approved leave and holidays. Month or Agenda view. Add to Google Calendar gives you a private link that shows these dates in Google, Apple or Outlook calendars.",
      },
    ],
  },
  {
    id: "crm",
    n: 5,
    title: "CRM",
    lead: "Winning work: who you are talking to, what you are chasing and what you promised to do next.",
    pages: [
      {
        name: "Clients",
        href: "/dashboard/clients",
        text: "Your customers with their contact details and TIN. A client's page shows their deals, projects, quotes, invoices and payments together.",
      },
      {
        name: "Follow-ups",
        href: "/dashboard/follow-ups",
        text: "Calls, meetings, emails and visits to make by a day, linked to a deal or client. Tick them off as you go; late ones show in red and on Home.",
      },
      {
        name: "Deals pipeline",
        href: "/dashboard/sales",
        text: "Every deal you are chasing: New lead → Contacted → Proposal sent → Negotiating → Won or Lost. Drag a card to move it. From a deal, make a quote, or start a project once it is won.",
      },
    ],
  },
  {
    id: "sales",
    n: 6,
    title: "Sales and stock",
    lead: "What you sell, selling it at the counter, and keeping count of what is on the shelf.",
    pages: [
      {
        name: "Sales counter",
        href: "/dashboard/counter",
        text: "A till. Tap products into the sale, change quantities, take off a discount (an amount or a %), pick the customer if you like, and choose how they paid. For cash, type what they handed over to see the change. Charge records the income, takes the stock and gives a numbered receipt to print. Only products with stock in Inventory can be sold: add stock first. Undo a sale from today's list.",
      },
      {
        name: "Quotes",
        href: "/dashboard/finance/quotes",
        text: "Price a job or an order, send it, mark it accepted or declined, then turn it into an invoice. Draft → Sent → Accepted or Declined.",
      },
      {
        name: "Products & services",
        href: "/dashboard/finance/items",
        text: "Your price list. Products show on the counter and in Inventory; services are for quotes and invoices. Changing a price only affects new sales.",
      },
      {
        name: "Inventory",
        href: "/dashboard/inventory",
        text: "How many of each product you have. Every new product is counted from the start; set a warning level for each. Stock in (with what you paid, added to expenses) and Recount by hand; counter sales and issued invoices take stock out on their own. History shows every change.",
      },
    ],
  },
  {
    id: "operations",
    n: 7,
    title: "Operations",
    lead: "Client work: projects, tasks and time. Shown when the business sells services.",
    pages: [
      {
        name: "Projects",
        href: "/dashboard/projects",
        text: "One piece of client work: its tasks, people, time, chat and money. Status is Active, On hold, Completed or Archived. Each project is billed by the hour (time × rate) or at a fixed price.",
      },
      {
        name: "Tasks",
        href: "/dashboard/tasks",
        text: "Tasks live inside projects. See Assigned to me, All open or Done, as a table or as cards. Each task has a status, priority, people, a due date, an estimate, sub-tasks, comments and a timer.",
      },
      {
        name: "Timesheets",
        href: "/dashboard/time",
        text: "The week's logged time, day by day. Fix an entry or add time you forgot to track. Billable time on hourly projects becomes an invoice from the project's Time tab.",
      },
    ],
  },
  {
    id: "people",
    n: 8,
    title: "People & HR",
    lead: "Who works here, their time off, the holidays, and getting new people started.",
    pages: [
      {
        name: "Staff directory",
        href: "/dashboard/people",
        text: "Everyone by department, with job title, manager, kind of job, start date and work phone. Each person fills in their own private details (personal phone and email, address, emergency contact); only they and HR see those.",
      },
      {
        name: "Leave",
        href: "/dashboard/leave",
        text: "Ask for annual, casual, sick, unpaid or other leave, for whole or half days. Your manager approves it (or your department's manager, else HR). HR sets the days each person gets and the working week. Holidays you close on don't count.",
      },
      {
        name: "Holidays",
        href: "/dashboard/holidays",
        text: "Poya, public and mercantile holidays and your own days off. HR adds Sri Lanka's gazetted list in one click and marks the days the business stays open.",
      },
      {
        name: "Onboarding",
        href: "/dashboard/onboarding",
        text: "A checklist for each new person, started when they join. HR sets the usual steps on the Template tab and ticks HR's steps; the new person ticks theirs.",
      },
    ],
  },
  {
    id: "finance",
    n: 9,
    title: "Finance & Accounting",
    lead: "Follows the money from the price you offer to the rupee that lands in the bank.",
    pages: [
      {
        name: "Overview",
        href: "/dashboard/finance",
        text: "Money clients owe you, what is overdue, money in and out this month and over six months, expenses by category and profit by project.",
      },
      {
        name: "Invoices",
        href: "/dashboard/finance/invoices",
        text: "Bill a client. Issuing gives the invoice its number and PDF, and takes counted products out of stock. Draft → Issued → Partly paid → Paid; void a mistake instead of deleting it (its stock goes back).",
      },
      {
        name: "Payments",
        href: "/dashboard/finance/payments",
        text: "Money received against invoices. Reverse a payment recorded by mistake.",
      },
      {
        name: "Income",
        href: "/dashboard/finance/income",
        text: "Money in that isn't an invoice payment. Counter sales are added here on their own.",
      },
      {
        name: "Expenses",
        href: "/dashboard/finance/expenses",
        text: "Money out, by category, with the receipt attached. Stock you receive with a cost is added here on its own.",
      },
      {
        name: "Suppliers",
        href: "/dashboard/suppliers",
        text: "The businesses you buy from, kept apart from your clients. Pick one when you receive stock.",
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
    n: 10,
    title: "Administration",
    lead: "Owners and Admins set the business up and decide who can do what.",
    pages: [
      {
        name: "Team & access",
        href: "/dashboard/members",
        text: "Everyone and their role. Invite with a link and an access code (send them separately), change roles, give one person an extra permission such as HR, disable someone who has left. The Owner can make custom roles on the Roles tab.",
      },
      {
        name: "Settings",
        href: "/dashboard/settings",
        text: "Business details and what you sell, logo and colours, departments (rename, give a manager, switch on or off), VAT, time tracking, invoice templates, finance categories, plan and storage.",
      },
      {
        name: "Your profile",
        href: "/dashboard/profile",
        text: "Your name and photo, your sign-in email (change it with a confirmation link), your businesses, and an optional birthday you choose whether to share.",
      },
    ],
  },
];

const ROLES: { key: RoleKey; name: string; sees: string; can: string }[] = [
  {
    key: "owner",
    name: "Owner",
    sees: "Everything",
    can: "Everything, including plan, billing, HR and custom roles",
  },
  {
    key: "admin",
    name: "Admin",
    sees: "All projects, clients, stock, team and settings. No finance",
    can: "Run the team, settings, stock and the counter, approve leave. Private staff details only if the Owner grants HR",
  },
  {
    key: "finance_manager",
    name: "Finance manager",
    sees: "All finance, clients, projects and stock",
    can: "Quotes, invoices, payments, income, expenses, bank statements, the counter",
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
    can: "Work on tasks, log time, chat, ask for leave. The counter or stock only if granted",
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
  { id: "everyday", label: "Everyday" },
  { id: "crm", label: "CRM" },
  { id: "sales", label: "Sales and stock" },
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
        strong && "border-brand bg-[#fff8e6] dark:bg-[#3a2f12]",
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
    <div className="grid w-full gap-4">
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
            lead="onbusinessdesk keeps a small business's customers, sales, stock, work, money and team in one place. Each business is a separate, private space; one person can belong to several."
          >
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-xl border bg-card p-4">
                <h3 className="mb-2 font-bold">Start a business</h3>
                <ol className="grid list-decimal gap-1.5 pl-5 text-sm">
                  <li>Choose Sign up free on onbusinessdesk.com and create your account.</li>
                  <li>
                    Set up the business: its name, what you sell (products, services or both), logo,
                    colours and the departments you need. You become its Owner.
                  </li>
                  <li>
                    Check Settings for VAT and invoice templates, and add your price list in
                    Products &amp; services, before your first sale.
                  </li>
                  <li>Invite your team from Team &amp; access.</li>
                </ol>
              </div>
              <div className="rounded-xl border bg-card p-4">
                <h3 className="mb-2 font-bold">Join a business</h3>
                <ol className="grid list-decimal gap-1.5 pl-5 text-sm">
                  <li>
                    Your Owner or Admin sends you an invitation link and, separately, an access
                    code.
                  </li>
                  <li>
                    Open the link (or choose Join with an invitation), type the code, and choose
                    your name and password.
                  </li>
                  <li>You land in that business with the role you were given.</li>
                </ol>
                <p className="mt-2 text-sm text-muted-foreground">
                  In more than one business? Pick one after signing in, or switch with the business
                  switcher in the top bar.
                </p>
              </div>
            </div>
          </Section>

          <Section
            id="around"
            n={2}
            title="Finding your way"
            lead="The sidebar holds every page your role can open; pages you can't use, departments the business switched off, and pages that don't fit what it sells are hidden."
          >
            <ul className="grid gap-2 text-sm sm:grid-cols-2">
              {[
                [
                  "Sidebar",
                  "A narrow strip of icons with their names. Home, My space and User manual open straight away. Click a department (CRM, Sales, Finance…) and the sidebar widens to show its pages; it narrows again when you pick one or move the pointer away.",
                ],
                [
                  "Top bar",
                  "A small handle at the top centre. Point at it or tap it and it slides down with the business switcher, the running timer and your photo.",
                ],
                [
                  "Business switcher",
                  "In the top bar: your business and role. Switch business or open its settings.",
                ],
                [
                  "Profile photo",
                  "In the top bar: your profile, this manual, Edit sidebar, light or dark theme and sidebar, sign out. Edit sidebar is also at the foot of the sidebar: move departments and pages, remove pages you don't use and add them back any time. The round button in the top right corner switches light and dark.",
                ],
                [
                  "Running timer",
                  "In the top bar while you time a task; the handle pulses green. Stop it there.",
                ],
                [
                  "On a phone",
                  "The menu button at the top left opens the sidebar, with the business switcher at its bottom; your photo is at the top right.",
                ],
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
            <div className="grid gap-3 overflow-x-auto rounded-2xl border bg-[#faf7f0] p-4 dark:bg-white/5">
              <p className="rounded-lg bg-white/70 px-3 py-2 text-center text-sm">
                <Link href="/dashboard/clients" className="font-semibold hover:underline">
                  Clients
                </Link>
                : every deal, project, quote and invoice belongs to a client
              </p>
              <div className="grid min-w-[640px] grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr_auto_1fr] gap-2">
                <Step name="Deal" page="Deals pipeline" href="/dashboard/sales" />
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
                Deal → Quote: price a deal from the Deals pipeline; the quote stays linked to it.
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
              <li>
                Products: stock comes in through Inventory (its cost goes to Expenses); a counter
                sale or an issued invoice takes it out and records the money. Nothing is typed
                twice.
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
            n={11}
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
                        className={cn(
                          "border-b last:border-0",
                          mine && "bg-[#fff8e6] dark:bg-[#3a2f12]",
                        )}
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
              The Owner can give one person an extra permission (such as HR, or the sales counter)
              in Team &amp; access without changing their whole role, or make a custom role with
              exactly the permissions a job needs, for example a Cashier who only uses the counter
              and Inventory.
            </p>
          </Section>
        </div>
      </div>
    </div>
  );
}
