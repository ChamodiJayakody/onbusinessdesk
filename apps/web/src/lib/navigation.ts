import type { Access } from "@obd/application";
import {
  ALL_DEPARTMENTS,
  sellsProducts,
  sellsServices,
  type DepartmentKey,
  type Offering,
  type PermissionKey,
} from "@obd/domain";

/**
 * Sidebar sections follow the department templates in Blueprint §18.2 (decided at the 17 Nov 2026
 * progress meeting). A link shows only if the person holds its permission, and a section shows only if
 * it has at least one visible link. Templates with no pages yet (Executive & Strategy, Marketing &
 * Growth, Customer Support) stay hidden until they get pages.
 *
 * These are navigation sections only. Putting people *in* departments (membership, managers,
 * department-scoped data) is phase 2. Pages and use cases still check every permission themselves.
 */
/** Icon names; the sidebar maps each to a lucide icon (components/app-shell.tsx). */
export type NavIcon =
  | "home"
  | "my-work"
  | "my-space"
  | "webhooks"
  | "time"
  | "calendar"
  | "chat"
  | "projects"
  | "clients"
  | "sales"
  | "overview"
  | "invoices"
  | "quotes"
  | "items"
  | "payments"
  | "income"
  | "expenses"
  | "suppliers"
  | "counter"
  | "inventory"
  | "dept-logistics"
  | "bank"
  | "leave"
  | "follow-ups"
  | "dept-sales"
  | "dept-crm"
  | "people"
  | "holidays"
  | "onboarding"
  | "dept-people"
  | "manual"
  | "team"
  | "settings"
  // department icons for the collapsed sidebar
  | "dept-projects"
  | "dept-finance"
  | "dept-admin";
export type NavLink = {
  href: string;
  label: string;
  icon: NavIcon;
  permission?: PermissionKey;
  /** Only for businesses that sell services (projects, time) or products (counter, stock). */
  only?: "services" | "products";
};
/** `icon` is the department's icon in the collapsed sidebar (sections with a title only). */
export type NavSection = {
  title: string | null;
  icon?: NavIcon;
  /** Which department switch (setup wizard) controls this section; none = always shown. */
  department?: DepartmentKey;
  links: NavLink[];
};

const SECTIONS: NavSection[] = [
  {
    title: null, // personal items, not part of any department
    links: [
      { href: "/dashboard", label: "Home", icon: "home" },
      { href: "/dashboard/my-space", label: "My space", icon: "my-space" },
      { href: "/dashboard/manual", label: "User manual", icon: "manual" },
    ],
  },
  {
    title: "CRM",
    icon: "dept-crm",
    department: "crm",
    links: [
      {
        href: "/dashboard/clients",
        label: "Clients",
        icon: "clients",
        permission: "crm.contact.read",
      },
      {
        href: "/dashboard/follow-ups",
        label: "Follow-ups",
        icon: "follow-ups",
        permission: "crm.contact.read",
      },
      {
        href: "/dashboard/sales",
        label: "Deals pipeline",
        icon: "sales",
        permission: "crm.contact.read",
      },
    ],
  },
  {
    title: "Sales",
    icon: "dept-sales",
    department: "sales",
    links: [
      {
        href: "/dashboard/counter",
        label: "Sales counter",
        icon: "counter",
        permission: "sales.sale.record",
        only: "products",
      },
      {
        href: "/dashboard/finance/quotes",
        label: "Quotes",
        icon: "quotes",
        permission: "finance.invoice.read",
      },
      {
        href: "/dashboard/finance/items",
        label: "Products & services",
        icon: "items",
        permission: "finance.invoice.read",
      },
    ],
  },
  {
    title: "Logistics",
    icon: "dept-logistics",
    department: "logistics",
    links: [
      {
        href: "/dashboard/inventory",
        label: "Inventory",
        icon: "inventory",
        permission: "logistics.stock.read",
        only: "products",
      },
    ],
  },
  {
    title: "Operations",
    icon: "dept-projects",
    department: "projects",
    links: [
      {
        href: "/dashboard/projects",
        label: "Projects",
        icon: "projects",
        permission: "project.project.read",
        only: "services",
      },
      {
        href: "/dashboard/tasks",
        label: "Tasks",
        icon: "my-work",
        permission: "project.task.read",
        only: "services",
      },
      {
        href: "/dashboard/chat",
        label: "Chat",
        icon: "chat",
        permission: "project.task.read",
      },
      {
        href: "/dashboard/calendar",
        label: "Calendar",
        icon: "calendar",
        permission: "project.task.read",
      },
      {
        href: "/dashboard/time",
        label: "Timesheets",
        icon: "time",
        permission: "project.task.read",
        only: "services",
      },
    ],
  },
  {
    title: "People & HR",
    icon: "dept-people",
    department: "people",
    links: [
      {
        href: "/dashboard/people",
        label: "Staff directory",
        icon: "people",
        permission: "hr.staff.read",
      },
      {
        href: "/dashboard/leave",
        label: "Leave",
        icon: "leave",
        permission: "iam.member.read",
      },
      {
        href: "/dashboard/holidays",
        label: "Holidays",
        icon: "holidays",
        permission: "hr.staff.read",
      },
      {
        href: "/dashboard/onboarding",
        label: "Onboarding",
        icon: "onboarding",
        permission: "hr.staff.read",
      },
    ],
  },
  {
    title: "Finance & Accounting",
    icon: "dept-finance",
    department: "finance",
    links: [
      {
        href: "/dashboard/finance",
        label: "Overview",
        icon: "overview",
        permission: "finance.dashboard.read",
      },
      {
        href: "/dashboard/finance/invoices",
        label: "Invoices",
        icon: "invoices",
        permission: "finance.invoice.read",
      },
      {
        href: "/dashboard/finance/payments",
        label: "Payments",
        icon: "payments",
        permission: "finance.payment.read",
      },
      {
        href: "/dashboard/finance/income",
        label: "Income",
        icon: "income",
        permission: "finance.income.read",
      },
      {
        href: "/dashboard/finance/expenses",
        label: "Expenses",
        icon: "expenses",
        permission: "finance.expense.read",
      },
      {
        href: "/dashboard/suppliers",
        label: "Suppliers",
        icon: "suppliers",
        permission: "crm.contact.read",
      },
      {
        href: "/dashboard/finance/bank",
        label: "Bank statements",
        icon: "bank",
        permission: "finance.payment.post",
      },
    ],
  },
  {
    title: "IT & Administration",
    icon: "dept-admin",
    department: "admin",
    links: [
      {
        href: "/dashboard/members",
        label: "Team & access",
        icon: "team",
        permission: "iam.member.read",
      },
      {
        href: "/dashboard/settings",
        label: "Settings",
        icon: "settings",
        permission: "org.settings.read",
      },
      {
        href: "/dashboard/webhooks",
        label: "Webhooks",
        icon: "webhooks",
        permission: "integrations.webhook.manage",
      },
    ],
  },
];

/**
 * `departments` are the ones the business switched on in its setup wizard (all, if not given).
 * Switching a department off only hides its links; every page still checks permissions itself.
 */
export function sidebarSections(
  access: Access,
  departments: readonly DepartmentKey[] = ALL_DEPARTMENTS,
  /** Names the business gave its departments (Settings → Departments). */
  names: Partial<Record<DepartmentKey, string>> = {},
  /** What the business sells: hides the pages it has no use for. */
  offering: Offering = "both",
): NavSection[] {
  return SECTIONS.filter((s) => !s.department || departments.includes(s.department))
    .map((section) => ({
      ...section,
      title: (section.department && names[section.department]) || section.title,
      links: section.links.filter(
        (l) =>
          (!l.permission || Boolean(access.permissions[l.permission])) &&
          (l.only !== "services" || sellsServices(offering)) &&
          (l.only !== "products" || sellsProducts(offering)),
      ),
    }))
    .filter((section) => section.links.length > 0);
}

/**
 * The department a page belongs to, from the sidebar: the section whose link is the page itself
 * or its closest parent (e.g. "/dashboard/sales/123" → CRM). Null for Home and pages
 * outside the sidebar. Used by the breadcrumbs.
 */
export function departmentOf(href: string): string | null {
  const path = href.split("?")[0] ?? href;
  let best: { title: string; len: number } | null = null;
  for (const section of SECTIONS) {
    if (!section.title) continue;
    for (const link of section.links) {
      if (path === link.href || path.startsWith(`${link.href}/`)) {
        if (!best || link.href.length > best.len)
          best = { title: section.title, len: link.href.length };
      }
    }
  }
  return best?.title ?? null;
}
