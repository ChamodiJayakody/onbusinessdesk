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
            <p className="text-[11px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">
              <DepartmentLabel text={eyebrow} />
            </p>
          )}
          <h1 className="flex min-w-0 items-center gap-2 text-[22px] font-extrabold tracking-tight">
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
      className="inline-flex w-fit items-center gap-1 rounded-full border bg-card py-1 pr-3 pl-2 text-[13px] font-semibold text-muted-foreground hover:text-foreground print:hidden"
    >
      <ChevronLeft className="size-4" aria-hidden />
      {children}
    </Link>
  );
}
