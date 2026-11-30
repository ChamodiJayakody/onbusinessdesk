import type { Category, Contact, EntryRow, ProjectSummary } from "@obd/application";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectClass } from "@/lib/labels";

/** The inputs shared by "record" and "edit" for both income and expenses. */
export function EntryFields({
  entry,
  today,
  currency,
  categories,
  contacts,
  projects,
  contactLabel,
  projectRequired,
}: {
  entry?: EntryRow;
  today: string;
  currency: string;
  categories: Category[];
  contacts: Contact[];
  projects: ProjectSummary[];
  contactLabel: string;
  projectRequired: boolean;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="grid gap-2">
        <Label htmlFor="entryDate">Date</Label>
        <Input
          id="entryDate"
          name="entryDate"
          type="date"
          defaultValue={entry?.entryDate ?? today}
          required
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="amount">Amount ({currency})</Label>
        <Input
          id="amount"
          name="amount"
          inputMode="decimal"
          placeholder="e.g. 12,500.00"
          defaultValue={entry?.amount}
          required
          pattern="[0-9,]+(\.[0-9]{1,2})?"
          title="A positive amount with at most 2 decimals"
        />
      </div>
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor="description">Description</Label>
        <Input
          id="description"
          name="description"
          defaultValue={entry?.description}
          required
          minLength={2}
          maxLength={200}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="categoryId">Category</Label>
        <select
          id="categoryId"
          name="categoryId"
          defaultValue={entry?.categoryId ?? ""}
          className={selectClass}
        >
          <option value="">No category</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.archived ? " (archived)" : ""}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="reference">Receipt / bill no. (optional)</Label>
        <Input
          id="reference"
          name="reference"
          defaultValue={entry?.reference ?? ""}
          maxLength={60}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="contactId">{contactLabel} (optional)</Label>
        <select
          id="contactId"
          name="contactId"
          defaultValue={entry?.contactId ?? ""}
          className={selectClass}
        >
          <option value="">None</option>
          {contacts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="projectId">
          Project{projectRequired ? " (one of yours)" : " (optional)"}
        </Label>
        <select
          id="projectId"
          name="projectId"
          defaultValue={entry?.projectId ?? ""}
          required={projectRequired}
          className={selectClass}
        >
          {!projectRequired && <option value="">None</option>}
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
