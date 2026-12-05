import { listCategories } from "@obd/application";
import { notFound } from "next/navigation";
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
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <form action={renameCategoryAction} className="flex flex-1 items-center gap-2">
                    <input type="hidden" name="id" value={c.id} />
                    <Input
                      name="name"
                      defaultValue={c.name}
                      aria-label="Category name"
                      required
                      minLength={2}
                      maxLength={60}
                      className={`h-8 max-w-64 ${c.archived ? "text-muted-foreground line-through" : ""}`}
                    />
                    <Button size="sm" variant="ghost">
                      Rename
                    </Button>
                  </form>
                  <form action={archiveCategoryAction}>
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="archived" value={c.archived ? "false" : "true"} />
                    <Button size="sm" variant="outline">
                      {c.archived ? "Restore" : "Archive"}
                    </Button>
                  </form>
                </li>
              ))}
            </ul>
            <form action={createCategoryAction} className="flex flex-wrap gap-2 border-t pt-4">
              <input type="hidden" name="kind" value={g.kind} />
              <Input
                name="name"
                placeholder="New category"
                required
                minLength={2}
                maxLength={60}
                className="max-w-64"
              />
              <Button variant="outline">Add category</Button>
            </form>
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
