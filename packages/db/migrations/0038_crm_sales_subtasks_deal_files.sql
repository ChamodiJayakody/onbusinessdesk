ALTER TABLE "files" DROP CONSTRAINT "files_owner_type_chk";--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "parent_task_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_parent_task_id_tasks_id_fk" FOREIGN KEY ("parent_task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tasks_parent_idx" ON "tasks" USING btree ("parent_task_id");--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_owner_type_chk" CHECK ("files"."owner_type" in ('project','finance_entry','deal'));--> statement-breakpoint
-- "Sales & CRM" becomes two departments: CRM (clients, follow-ups, pipeline) and Sales (quotes,
-- products and services). Every business gets a CRM row, switched on or off like its Sales row.
INSERT INTO "departments" ("org_id", "key", "name", "active")
SELECT d."org_id", 'crm', 'CRM', d."active" FROM "departments" d WHERE d."key" = 'sales'
ON CONFLICT ("org_id", "key") DO NOTHING;--> statement-breakpoint
UPDATE "departments" SET "name" = 'Sales', "updated_at" = now()
WHERE "key" = 'sales' AND "name" = 'Sales & CRM';
