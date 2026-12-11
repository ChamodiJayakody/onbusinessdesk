import { listCategories } from "@obd/application";
import { notFound } from "next/navigation";
import { Pencil, Plus } from "lucide-react";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { archiveCategoryAction, createCategoryAction, renameCategoryAction } from "../actions";
import { BackLink, PageHeader } from "@/components/page-header";

export default async function CategoriesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  if (!access.permissions["finance.category.manage"]) notFound();
  const { error } = await searchParams;
  const db = getDb();
  const groups = [
    { kind: "expense" as const, title: "Expense categories" },
    { kind: "income" as const, title: "Income categories" },
  ];
  const lists = await Promise.all(
    groups.map((g) => listCategories(db, actor, org.id, g.kind, { includeArchived: true })),
  );

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4">
      <BackLink href="/dashboard/settings?tab=categories">Settings</BackLink>
      <PageHeader
        eyebrow="Finance & Accounting"
        title="Categories"
        description="Labels for income and expenses, so the Finance overview can show where money comes from and goes."
      />
      <FormError message={error} />
      {groups.map((g, i) => (
        <Card key={g.kind}>
          <CardHeader>
            <CardTitle>{g.title}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <ul className="divide-y text-sm">
              {lists[i]!.map((c) => (
                <li key={c.id} className="py-2">
                  <details className="group">
                    <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
                      <span
                        className={
                          c.archived ? "text-muted-foreground line-through" : "font-medium"
                        }
                      >
                        {c.name}
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-sm font-medium text-muted-foreground group-open:hidden hover:bg-muted hover:text-foreground">
                          <Pencil className="size-3.5" aria-hidden /> Rename
                        </span>
                      </span>
                    </summary>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <form
                        action={renameCategoryAction}
                        className="flex flex-1 items-center gap-2"
                      >
                        <input type="hidden" name="id" value={c.id} />
                        <Input
                          name="name"
                          defaultValue={c.name}
                          aria-label="Category name"
                          required
                          minLength={2}
                          maxLength={60}
                          className="h-8 max-w-64"
                        />
                        <Button size="sm">Save</Button>
                      </form>
                      <form action={archiveCategoryAction}>
                        <input type="hidden" name="id" value={c.id} />
                        <input
                          type="hidden"
                          name="archived"
                          value={c.archived ? "false" : "true"}
                        />
                        <Button size="sm" variant="outline">
                          {c.archived ? "Restore" : "Archive"}
                        </Button>
                      </form>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
            <details className="border-t pt-4">
              <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 [&::-webkit-details-marker]:hidden">
                <Plus className="size-4" aria-hidden /> Add category
              </summary>
              <form action={createCategoryAction} className="mt-3 flex flex-wrap gap-2">
                <input type="hidden" name="kind" value={g.kind} />
                <Input
                  name="name"
                  placeholder="New category"
                  required
                  minLength={2}
                  maxLength={60}
                  className="max-w-64"
                />
                <Button>Add</Button>
              </form>
            </details>
          </CardContent>
        </Card>
      ))}
      <p className="text-sm text-muted-foreground">
        Archived categories can&apos;t be picked for new records, but stay on the records that
        already use them.
      </p>
    </div>
  );
}
