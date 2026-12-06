ALTER TABLE "organizations" ADD COLUMN "time_billing" text DEFAULT 'fixed' NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "billing_method" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_time_billing_chk" CHECK ("organizations"."time_billing" in ('fixed','hourly'));--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_billing_method_chk" CHECK ("projects"."billing_method" in ('fixed','hourly'));--> statement-breakpoint
-- Businesses already using hourly billing (a rate set or time billed) keep it switched on.
UPDATE organizations o SET time_billing = 'hourly'
WHERE EXISTS (SELECT 1 FROM projects p WHERE p.org_id = o.id AND p.hourly_rate_minor IS NOT NULL)
   OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.org_id = o.id AND pm.hourly_rate_minor IS NOT NULL)
   OR EXISTS (SELECT 1 FROM time_entries te WHERE te.org_id = o.id AND te.invoice_id IS NOT NULL);
