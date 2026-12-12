import type { Contact, ProjectDetail } from "@obd/application";
import { ProjectColorPicker } from "@/components/projects/color-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fieldClass, selectClass } from "@/lib/labels";

/** The inputs shared by "new project" and "edit project". */
export function ProjectFields({
  project,
  clients,
}: {
  project?: ProjectDetail;
  clients: Contact[];
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor="name">Project name</Label>
        <Input
          id="name"
          name="name"
          defaultValue={project?.name}
          required
          minLength={2}
          maxLength={120}
        />
      </div>
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor="clientId">Client (optional)</Label>
        <select
          id="clientId"
          name="clientId"
          defaultValue={project?.clientId ?? ""}
          className={selectClass}
        >
          <option value="">No client</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="startDate">Start date (optional)</Label>
        <Input
          id="startDate"
          name="startDate"
          type="date"
          defaultValue={project?.startDate ?? ""}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="dueDate">Due date (optional)</Label>
        <Input id="dueDate" name="dueDate" type="date" defaultValue={project?.dueDate ?? ""} />
      </div>
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor="description">Description (optional)</Label>
        <textarea
          id="description"
          name="description"
          rows={3}
          defaultValue={project?.description ?? ""}
          maxLength={2000}
          className={fieldClass}
        />
      </div>
      <div className="sm:col-span-2">
        <ProjectColorPicker value={project?.color} />
      </div>
    </div>
  );
}
