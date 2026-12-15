import {
  AppError,
  dealsForContact,
  getContact,
  listInvoices,
  listPayments,
  listProjects,
  listQuotes,
  listTasks,
  PAYMENT_METHOD_LABELS,
  type ProjectSummary,
} from "@obd/application";
import { STAGE_LABELS } from "@obd/domain";
import { FolderKanban, Mail, Phone } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClientLogoForm } from "@/components/clients/client-logo-form";
import { CopyButton, InlineField } from "@/components/clients/inline-field";
import { ConfirmDelete } from "@/components/confirm-delete";
import { FormError } from "@/components/form-error";
import { BackLink } from "@/components/page-header";
import { ColorStrip } from "@/components/projects/color-strip";
import { FollowUpsCard } from "@/components/sales/follow-ups-card";
import { EmptyState } from "@/components/section/empty-state";
import { SectionTabs, type SectionTab } from "@/components/section/section-tabs";
import { TaskList } from "@/components/tasks/task-list";
import { Notice } from "@/components/time/time-bits";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { initials } from "@/lib/initials";
import { todayIn } from "@/lib/labels";
import { contactLogoUrl } from "@/lib/logo-url";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { deleteContactAction } from "../actions";

const TABS = ["overview", "projects", "tasks", "deals", "quotes", "invoices", "payments"] as const;
type Tab = (typeof TABS)[number];

/** Runs a read the person may not be allowed to do; "not allowed" becomes the fallback. */
const allowed = <T,>(p: Promise<T>, fallback: T): Promise<T> =>
  p.catch((e) => {
    if (e instanceof AppError) return fallback;
    throw e;
  });

const STATUS_LABEL: Record<string, string> = {
  active: "Active",
  on_hold: "On hold",
  completed: "Completed",
  archived: "Archived",
};

/**
 * Everything about one client in one place: details (changed where they're shown), their
 * projects and tasks, deals and follow-ups, quotes, invoices and payments. One thing per tab.
 */
export default async function ContactPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; error?: string; saved?: string; logo?: string }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  const { id } = await params;
  const sp = await searchParams;
  if (!access.permissions["crm.contact.read"]) notFound();
  const p = access.permissions;
  const canEdit = Boolean(p["crm.contact.update"]);
  const db = getDb();
  const today = todayIn();
  // the client and everything listed with it load at the same time (no waiting in turn); for a
  // supplier the lists are simply not shown
  const contactP = getContact(db, actor, org.id, id);
  contactP.catch(() => undefined);
  const listsP = Promise.all([
    p["project.project.read"]
      ? allowed(listProjects(db, actor, org.id, { includeArchived: true }), [] as ProjectSummary[])
      : ([] as ProjectSummary[]),
    dealsForContact(db, actor, org.id, id),
    p["finance.invoice.read"]
      ? allowed(
          listQuotes(db, actor, org.id, "all", today).then((r) => r.quotes),
          [],
        )
      : [],
    p["finance.invoice.read"] ? allowed(listInvoices(db, actor, org.id, "all", today), null) : null,
    p["finance.payment.read"]
      ? allowed(
          listPayments(db, actor, org.id).then((r) => r.payments),
          [],
        )
      : [],
    p["project.task.read"] ? allowed(listTasks(db, actor, org.id, "open"), []) : [],
  ]);
  listsP.catch(() => undefined);
  const contact = await contactP.catch((e) => {
    if (e instanceof AppError) notFound();
    throw e;
  });
  const isClient = contact.kind === "client";
  const base = `/dashboard/clients/${contact.id}`;
  const lists = await listsP;
  const [projects, deals, quotes, invoices, payments, openTasks] = isClient
    ? lists
    : ([[], [], [], null, [], []] as unknown as typeof lists);
  const mine = {
    projects: projects.filter((x) => x.clientId === contact.id),
    quotes: quotes.filter((q) => q.contactId === contact.id),
    invoices: (invoices?.invoices ?? []).filter((i) => i.contactId === contact.id),
    payments: payments.filter((x) => x.contactId === contact.id),
  };
  const projectIds = new Set(mine.projects.map((x) => x.id));
  const tasks = openTasks.filter((t) => projectIds.has(t.projectId));
  const currency = invoices?.currency ?? "LKR";
  const owed = mine.invoices
    .filter((i) => i.currency === currency)
    .reduce((sum, i) => sum + Number(i.balance), 0);
  const overdue = mine.invoices.some((i) => i.overdue);
  const billed = mine.invoices
    .filter((i) => i.currency === currency && i.status !== "draft" && i.status !== "void")
    .reduce((sum, i) => sum + Number(i.total), 0);

  const tabs: SectionTab[] = [
    { key: "overview", label: "Overview", href: base },
    ...(isClient
      ? ([
          p["project.project.read"] && {
            key: "projects",
            label: "Projects",
            href: `${base}?tab=projects`,
            count: mine.projects.length,
          },
          p["project.task.read"] && {
            key: "tasks",
            label: "Open tasks",
            href: `${base}?tab=tasks`,
            count: tasks.length,
          },
          {
            key: "deals",
            label: "Deals",
            href: `${base}?tab=deals`,
            count: deals.length,
          },
          p["finance.invoice.read"] && {
            key: "quotes",
            label: "Quotes",
            href: `${base}?tab=quotes`,
            count: mine.quotes.length,
          },
          p["finance.invoice.read"] && {
            key: "invoices",
            label: "Invoices",
            href: `${base}?tab=invoices`,
            count: mine.invoices.length,
          },
          p["finance.payment.read"] && {
            key: "payments",
            label: "Payments",
            href: `${base}?tab=payments`,
            count: mine.payments.length,
          },
        ].filter(Boolean) as SectionTab[])
      : []),
  ];
  const wanted = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : "overview";
  const tab: Tab = tabs.some((t) => t.key === wanted) ? wanted : "overview";
  const logo = contactLogoUrl(contact.id, contact.logoVersion);
  const back = isClient ? "/dashboard/clients" : "/dashboard/suppliers";

  return (
    <div className="grid w-full max-w-5xl gap-4">
      <BackLink href={back} current={contact.name}>
        {isClient ? "Clients" : "Suppliers"}
      </BackLink>
      <FormError message={sp.error} />
      <Notice message={sp.saved ? "Saved." : undefined} />

      {/* who they are, at a glance */}
      <Card className="relative overflow-hidden">
        <ColorStrip
          color={contact.color}
          className="inset-y-0 w-1.5 rounded-none"
          title="Their project's colour"
        />
        <CardContent className="flex flex-wrap items-center gap-5 pt-6">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element -- a small private logo with a versioned URL
            <img
              src={logo}
              alt=""
              className="size-16 shrink-0 rounded-2xl border bg-white object-cover"
            />
          ) : (
            <span
              className="flex size-16 shrink-0 items-center justify-center rounded-2xl text-lg font-bold text-white"
              style={{ backgroundColor: contact.color ?? "var(--primary)" }}
              aria-hidden
            >
              {initials(contact.name)}
            </span>
          )}
          <div className="grid min-w-0 flex-1 gap-1">
            <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {isClient ? "Client" : "Supplier"}
            </p>
            <h1 className="flex min-w-0 items-center gap-1 text-2xl font-semibold tracking-tight">
              <span className="truncate">{contact.name}</span>
              <CopyButton value={contact.name} label="name" />
            </h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              {contact.email && (
                <span className="flex items-center gap-1.5">
                  <Mail className="size-3.5" aria-hidden />
                  <a href={`mailto:${contact.email}`} className="hover:underline">
                    {contact.email}
                  </a>
                  <CopyButton value={contact.email} label="email" />
                </span>
              )}
              {contact.phone && (
                <span className="flex items-center gap-1.5">
                  <Phone className="size-3.5" aria-hidden />
                  <a href={`tel:${contact.phone.replace(/\s/g, "")}`} className="hover:underline">
                    {contact.phone}
                  </a>
                  <CopyButton value={contact.phone} label="phone" />
                </span>
              )}
            </div>
          </div>
          {isClient && (
            <dl className="grid grid-cols-3 gap-6 text-right">
              {p["project.project.read"] && (
                <Stat
                  label="Projects"
                  value={String(mine.projects.filter((x) => x.status !== "archived").length)}
                />
              )}
              {invoices && (
                <>
                  <Stat label="Billed" value={formatMoney(billed.toFixed(2), currency)} />
                  <Stat
                    label="Owes you"
                    value={formatMoney(owed.toFixed(2), currency)}
                    tone={overdue ? "text-destructive" : undefined}
                  />
                </>
              )}
            </dl>
          )}
        </CardContent>
      </Card>

      <SectionTabs tabs={tabs} active={tab} />

      {tab === "overview" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent>
              <dl>
                <InlineField
                  contactId={contact.id}
                  field="name"
                  label="Name"
                  value={contact.name}
                  canEdit={canEdit}
                  copy
                />
                <InlineField
                  contactId={contact.id}
                  field="email"
                  label="Email"
                  value={contact.email}
                  canEdit={canEdit}
                  copy
                  type="email"
                />
                <InlineField
                  contactId={contact.id}
                  field="phone"
                  label="Phone"
                  value={contact.phone}
                  canEdit={canEdit}
                  copy
                  type="tel"
                />
                <InlineField
                  contactId={contact.id}
                  field="address"
                  label="Address"
                  value={contact.address}
                  canEdit={canEdit}
                  multiline
                />
                <InlineField
                  contactId={contact.id}
                  field="tin"
                  label="TIN"
                  value={contact.tin}
                  canEdit={canEdit}
                  copy
                  placeholder="9 digits"
                />
                <InlineField
                  contactId={contact.id}
                  field="notes"
                  label="Notes"
                  value={contact.notes}
                  canEdit={canEdit}
                  multiline
                />
              </dl>
            </CardContent>
          </Card>
          <div className="grid content-start gap-4">
            {canEdit && (
              <Card>
                <CardHeader>
                  <CardTitle>Logo</CardTitle>
                </CardHeader>
                <CardContent>
                  {logo && sp.logo !== "1" ? (
                    <div className="flex items-center justify-between gap-3">
                      {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
                      <img src={logo} alt="" className="size-14 rounded-xl border object-cover" />
                      <Link
                        href={`${base}?logo=1`}
                        className="text-sm font-semibold text-primary hover:underline"
                      >
                        Change logo
                      </Link>
                    </div>
                  ) : (
                    <ClientLogoForm contactId={contact.id} hasLogo={Boolean(logo)} />
                  )}
                </CardContent>
              </Card>
            )}
            {p["crm.contact.delete"] && (
              <Card>
                <CardHeader>
                  <CardTitle>Delete {isClient ? "client" : "supplier"}</CardTitle>
                </CardHeader>
                <CardContent>
                  <ConfirmDelete
                    action={deleteContactAction}
                    fields={{ id: contact.id }}
                    label={`Delete ${isClient ? "client" : "supplier"}`}
                    what="Only possible while nothing (projects, invoices, money records) is linked to them."
                  />
                </CardContent>
              </Card>
            )}
          </div>
          {isClient && (
            <div className="lg:col-span-2">
              <FollowUpsCard actor={actor} orgId={org.id} contactId={contact.id} back={base} />
            </div>
          )}
        </div>
      )}

      {tab === "projects" &&
        (mine.projects.length === 0 ? (
          <EmptyState
            title={`No projects for ${contact.name} yet`}
            action={
              p["project.project.create"]
                ? { label: "New project", href: "/dashboard/projects?tab=new" }
                : undefined
            }
          />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {mine.projects.map((x) => (
              <li key={x.id}>
                <Link
                  href={`/dashboard/projects/${x.id}`}
                  className="relative grid gap-2 overflow-hidden rounded-xl border bg-card p-4 pl-5"
                >
                  <ColorStrip color={x.color} className="inset-y-0 w-1.5 rounded-none" />
                  <span className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2 font-semibold">
                      <FolderKanban className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="truncate">{x.name}</span>
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {STATUS_LABEL[x.status] ?? x.status}
                    </span>
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {x.doneCount} of {x.taskCount} tasks done
                    {x.dueDate && ` · due ${x.dueDate}`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ))}

      {tab === "tasks" &&
        (tasks.length === 0 ? (
          <EmptyState title="No open tasks on their projects" />
        ) : (
          <TaskList tasks={tasks} view="table" today={today} list="client-tasks" />
        ))}

      {tab === "deals" &&
        (deals.length === 0 ? (
          <EmptyState
            title={`No deals with ${contact.name} yet`}
            action={
              p["crm.contact.create"]
                ? { label: "New deal", href: "/dashboard/sales?new=1" }
                : undefined
            }
          />
        ) : (
          <Rows>
            {deals.map((d) => (
              <Row key={d.id} href={`/dashboard/sales/${d.id}`}>
                <span className="min-w-0 flex-1 truncate font-semibold">{d.title}</span>
                <span className="text-muted-foreground">{STAGE_LABELS[d.stage]}</span>
                <span className="w-36 text-right font-semibold tabular-nums">
                  {formatMoney(d.value, currency)}
                </span>
              </Row>
            ))}
          </Rows>
        ))}

      {tab === "quotes" &&
        (mine.quotes.length === 0 ? (
          <EmptyState title="No quotes yet" />
        ) : (
          <Rows>
            {mine.quotes.map((q) => (
              <Row key={q.id} href={`/dashboard/finance/quotes/${q.id}`} color={q.projectColor}>
                <span className="w-28 font-semibold tabular-nums">{q.number ?? "Draft"}</span>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">
                  {q.projectName ?? "No project"}
                </span>
                <span className="text-muted-foreground capitalize">
                  {q.expired ? "expired" : q.status}
                </span>
                <span className="w-36 text-right font-semibold tabular-nums">
                  {formatMoney(q.total, q.currency)}
                </span>
              </Row>
            ))}
          </Rows>
        ))}

      {tab === "invoices" &&
        (mine.invoices.length === 0 ? (
          <EmptyState title="No invoices yet" />
        ) : (
          <Rows>
            {mine.invoices.map((i) => (
              <Row key={i.id} href={`/dashboard/finance/invoices/${i.id}`} color={i.projectColor}>
                <span className="w-28 font-semibold tabular-nums">{i.number ?? "Draft"}</span>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">
                  {i.projectName ?? "No project"}
                </span>
                <span
                  className={cn(
                    "text-muted-foreground",
                    i.overdue && "font-semibold text-destructive",
                  )}
                >
                  {i.overdue ? "Overdue" : i.status.replace("_", " ")}
                </span>
                <span className="w-36 text-right font-semibold tabular-nums">
                  {formatMoney(i.total, i.currency)}
                </span>
              </Row>
            ))}
          </Rows>
        ))}

      {tab === "payments" &&
        (mine.payments.length === 0 ? (
          <EmptyState title="No payments yet" />
        ) : (
          <Rows>
            {mine.payments.map((x) => (
              <Row
                key={x.id}
                href={`/dashboard/finance/invoices/${x.invoiceId}`}
                color={x.projectColor}
              >
                <span className="w-28 text-muted-foreground tabular-nums">{x.paymentDate}</span>
                <span className="min-w-0 flex-1 truncate">
                  {x.invoiceNumber ?? "Invoice"} · {PAYMENT_METHOD_LABELS[x.method]}
                </span>
                <span
                  className={cn(
                    "w-36 text-right font-semibold tabular-nums",
                    x.reversed && "text-muted-foreground line-through",
                  )}
                >
                  {formatMoney(x.amount, x.currency)}
                </span>
              </Row>
            ))}
          </Rows>
        ))}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="grid gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("text-lg font-semibold tabular-nums", tone)}>{value}</dd>
    </div>
  );
}

function Rows({ children }: { children: React.ReactNode }) {
  return <ul className="divide-y overflow-hidden rounded-xl border bg-card text-sm">{children}</ul>;
}

function Row({
  href,
  color,
  children,
}: {
  href: string;
  color?: string | null;
  children: React.ReactNode;
}) {
  return (
    <li>
      <Link
        href={href}
        className="relative flex items-center gap-4 px-4 py-3 pl-5 hover:bg-muted/40"
      >
        <ColorStrip color={color} />
        {children}
      </Link>
    </li>
  );
}
