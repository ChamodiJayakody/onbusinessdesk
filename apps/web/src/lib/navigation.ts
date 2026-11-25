import type { Access } from "@obd/application";
import type { PermissionKey } from "@obd/domain";

/**
 * Sidebar sections follow the department templates in Blueprint §18.2 (decided at the 17 Nov 2026
 * progress meeting). A link shows only if the person holds its permission, and a section shows only if
 * it has at least one visible link. Templates with no pages yet (Executive & Strategy, Operations,
 * Sales & CRM, Marketing & Growth, People & HR, Customer Support) stay hidden until they get pages.
 *
 * These are navigation sections only. Putting people *in* departments (membership, managers,
 * department-scoped data) is phase 2. Pages and use cases still check every permission themselves.
 */
type NavLink = { href: string; label: string; permission?: PermissionKey };
type NavSection = { title: string | null; links: NavLink[] };

const SECTIONS: NavSection[] = [
  {
    title: null, // personal items, not part of any department
    links: [
      { href: "/dashboard", label: "Home" },
      { href: "/dashboard/my-work", label: "My work", permission: "project.task.read" },
    ],
  },
  {
    title: "Projects & Delivery",
    links: [
      { href: "/dashboard/projects", label: "Projects", permission: "project.project.read" },
      // Clients live here until Sales & CRM gets its own pages
      { href: "/dashboard/clients", label: "Clients", permission: "crm.contact.read" },
    ],
  },
  {
    title: "Finance & Accounting",
    links: [
      { href: "/dashboard/finance", label: "Overview", permission: "finance.dashboard.read" },
      {
        href: "/dashboard/finance/invoices",
        label: "Invoices",
        permission: "finance.invoice.read",
      },
      {
        href: "/dashboard/finance/payments",
        label: "Payments",
        permission: "finance.payment.read",
      },
      { href: "/dashboard/finance/income", label: "Income", permission: "finance.income.read" },
      {
        href: "/dashboard/finance/expenses",
        label: "Expenses",
        permission: "finance.expense.read",
      },
      {
        href: "/dashboard/finance/categories",
        label: "Categories",
        permission: "finance.category.manage",
      },
    ],
  },
  {
    title: "IT & Administration",
    links: [
      { href: "/dashboard/members", label: "Team", permission: "iam.member.read" },
      { href: "/dashboard/settings", label: "Settings", permission: "org.settings.read" },
    ],
  },
];

export function sidebarSections(access: Access): NavSection[] {
  return SECTIONS.map((section) => ({
    ...section,
    links: section.links.filter((l) => !l.permission || Boolean(access.permissions[l.permission])),
  })).filter((section) => section.links.length > 0);
}
