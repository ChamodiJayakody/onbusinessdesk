import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { DepartmentLabel } from "./department-names";

/**
 * The top of every page: an optional back link, the department in small capitals,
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

/** "‹ Invoices": a small pill that goes back up one level. */
export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex w-fit items-center gap-1 rounded-full border border-white/80 bg-white/70 py-1 pr-3 pl-2 text-[13px] font-medium text-muted-foreground shadow-[0_4px_12px_rgb(0_0_0/0.04)] hover:bg-white hover:text-foreground print:hidden"
    >
      <ChevronLeft className="size-4" aria-hidden />
      {children}
    </Link>
  );
}
