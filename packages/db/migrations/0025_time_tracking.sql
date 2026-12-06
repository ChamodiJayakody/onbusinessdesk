CREATE TABLE "time_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"task_id" uuid,
	"entry_date" date NOT NULL,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"minutes" integer,
	"note" text,
	"billable" boolean DEFAULT true NOT NULL,
	"invoice_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "time_entries_minutes_chk" CHECK ("time_entries"."minutes" between 1 and 1440),
	CONSTRAINT "time_entries_shape_chk" CHECK (("time_entries"."started_at" is not null and "time_entries"."ended_at" is null and "time_entries"."minutes" is null) or "time_entries"."minutes" is not null),
	CONSTRAINT "time_entries_note_chk" CHECK (length("time_entries"."note") <= 500)
);
--> statement-breakpoint
ALTER TABLE "project_members" ADD COLUMN "hourly_rate_minor" bigint;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "hourly_rate_minor" bigint;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "time_entries_org_date_idx" ON "time_entries" USING btree ("org_id","entry_date");--> statement-breakpoint
CREATE INDEX "time_entries_project_idx" ON "time_entries" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "time_entries_task_idx" ON "time_entries" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "time_entries_invoice_idx" ON "time_entries" USING btree ("invoice_id");--> statement-breakpoint
CREATE UNIQUE INDEX "time_entries_running_uq" ON "time_entries" USING btree ("org_id","user_id") WHERE "time_entries"."ended_at" is null and "time_entries"."started_at" is not null;--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_rate_chk" CHECK ("project_members"."hourly_rate_minor" >= 0);--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_rate_chk" CHECK ("projects"."hourly_rate_minor" >= 0);--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON time_entries TO obd_app;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON time_entries FROM anon, authenticated;
  END IF;
END
$$;--> statement-breakpoint
ALTER TABLE time_entries ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE time_entries FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY time_entries_tenant ON time_entries TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());--> statement-breakpoint
-- Billed time is locked: once an entry is on an invoice only that link may change
-- (a deleted draft or a voided invoice frees it), and it can't be deleted.
CREATE OR REPLACE FUNCTION time_entries_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.invoice_id IS NOT NULL THEN
      RAISE EXCEPTION 'billed time can''t be deleted' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.invoice_id IS NOT NULL AND (
    NEW.user_id, NEW.project_id, NEW.entry_date, NEW.started_at, NEW.ended_at, NEW.minutes,
    NEW.note, NEW.billable
  ) IS DISTINCT FROM (
    OLD.user_id, OLD.project_id, OLD.entry_date, OLD.started_at, OLD.ended_at, OLD.minutes,
    OLD.note, OLD.billable
  ) THEN
    RAISE EXCEPTION 'billed time can''t be changed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER time_entries_guard BEFORE UPDATE OR DELETE ON time_entries
  FOR EACH ROW EXECUTE FUNCTION time_entries_guard();
--> statement-breakpoint
-- People's own hourly rates on a project: the app may change only that column.
GRANT UPDATE (hourly_rate_minor) ON project_members TO obd_app;
