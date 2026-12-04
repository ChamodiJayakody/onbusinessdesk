import Link from "next/link";
import { Button } from "@/components/ui/button";

/** What an empty list says, with the next step as a button when the person can take it. */
export function EmptyState({
  title,
  text,
  action,
}: {
  title: string;
  text?: string;
  action?: { label: string; href: string };
}) {
  return (
    <div className="grid justify-items-center gap-2 rounded-lg border border-dashed bg-card px-6 py-10 text-center">
      <p className="font-bold">{title}</p>
      {text && <p className="max-w-md text-sm text-muted-foreground">{text}</p>}
      {action && (
        <Button asChild size="sm" className="mt-2">
          <Link href={action.href}>{action.label}</Link>
        </Button>
      )}
    </div>
  );
}
