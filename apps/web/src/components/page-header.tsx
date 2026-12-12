import { ChevronRight, Home as HomeIcon } from "lucide-react";
import Link from "next/link";
import { departmentOf } from "@/lib/navigation";
import { DepartmentLabel } from "./department-names";

/**
 * The top of every page: optional breadcrumbs, the department in small letters,
 * the page title, an optional line under it, and buttons on the right.
 */
export function PageHeader({
  eyebrow,
  title,
  description,
  back,
  actions,
}: {
  eyebrow?: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  back?: { href: string; label: string };
  actions?: React.ReactNode;
}) {
  return (
    <header className="grid gap-3">
      {back && <BackLink href={back.href}>{back.label}</BackLink>}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          {eyebrow && (
            <p className="text-xs font-medium text-muted-foreground">
              <DepartmentLabel text={eyebrow} />
            </p>
          )}
          <h1 className="flex min-w-0 items-center gap-2 text-[24px] font-semibold tracking-tight">
            <span className="truncate">{title}</span>
            {/* the business colour, as a small mark after the title */}
            <span
              aria-hidden
              className="size-2 shrink-0 translate-y-[-0.35em] rounded-full bg-brand"
            />
          </h1>
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}

/**
 * Breadcrumbs: Home › the department › the page one level up (a link) › this item. So people can
 * see where they are and step back to any level, not just one. The department comes from the
 * sidebar; `current` is this page's own name (left out when the title below already says it).
 */
export function BackLink({
  href,
  current,
  children,
}: {
  href: string;
  current?: React.ReactNode;
  children: React.ReactNode;
}) {
  const department = departmentOf(href);
  return (
    <nav aria-label="Breadcrumb" className="print:hidden">
      <ol className="flex flex-wrap items-center gap-1 text-[13px] text-muted-foreground">
        <li>
          <Link
            href="/dashboard"
            className="inline-flex items-center rounded-full px-1.5 py-0.5 hover:bg-white/70 hover:text-foreground"
          >
            <HomeIcon className="size-3.5" aria-hidden />
            <span className="sr-only">Home</span>
          </Link>
        </li>
        {department && (
          <li className="flex items-center gap-1">
            <ChevronRight className="size-3.5 opacity-60" aria-hidden />
            <span className="px-1">
              <DepartmentLabel text={department} />
            </span>
          </li>
        )}
        <li className="flex items-center gap-1">
          <ChevronRight className="size-3.5 opacity-60" aria-hidden />
          <Link
            href={href}
            className="rounded-full px-1.5 py-0.5 font-medium text-foreground/80 hover:bg-white/70 hover:text-foreground"
          >
            {children}
          </Link>
        </li>
        {current && (
          <li className="flex min-w-0 items-center gap-1">
            <ChevronRight className="size-3.5 opacity-60" aria-hidden />
            <span aria-current="page" className="max-w-[40ch] truncate px-1">
              {current}
            </span>
          </li>
        )}
      </ol>
    </nav>
  );
}
