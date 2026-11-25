import { ChevronLeft } from "lucide-react";
import Link from "next/link";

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
            <p className="text-xs font-bold tracking-[0.08em] text-muted-foreground uppercase">
              {eyebrow}
            </p>
          )}
          <h1 className="truncate text-[28px] font-extrabold tracking-tight">{title}</h1>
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
