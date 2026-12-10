CREATE TABLE "follow_ups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"title" text NOT NULL,
	"kind" text DEFAULT 'call' NOT NULL,
	"due_date" date NOT NULL,
	"due_time" text,
	"deal_id" uuid,
	"contact_id" uuid,
	"assignee_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"notes" text,
	"done_at" timestamp with time zone,
	"done_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "follow_ups_title_chk" CHECK (length(trim("follow_ups"."title")) between 1 and 200),
	CONSTRAINT "follow_ups_kind_chk" CHECK ("follow_ups"."kind" in ('call','meeting','email','visit','other')),
	CONSTRAINT "follow_ups_time_chk" CHECK ("follow_ups"."due_time" is null or "follow_ups"."due_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
	CONSTRAINT "follow_ups_notes_chk" CHECK (length("follow_ups"."notes") <= 1000),
	CONSTRAINT "follow_ups_done_chk" CHECK (("follow_ups"."done_at" is null) = ("follow_ups"."done_by" is null) or "follow_ups"."done_by" is null)
);
--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_assignee_id_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_done_by_users_id_fk" FOREIGN KEY ("done_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "follow_ups_org_assignee_idx" ON "follow_ups" USING btree ("org_id","assignee_id","due_date");--> statement-breakpoint
CREATE INDEX "follow_ups_org_deal_idx" ON "follow_ups" USING btree ("org_id","deal_id");--> statement-breakpoint
CREATE INDEX "follow_ups_org_contact_idx" ON "follow_ups" USING btree ("org_id","contact_id");--> statement-breakpoint
-- Sales & CRM now has pages (Clients and the Sales pipeline move there from Operations), so each
-- business keeps the same on/off choice it had for Operations.
UPDATE departments s SET active = o.active, updated_at = now()
FROM departments o
WHERE s.key = 'sales' AND o.key = 'projects' AND o.org_id = s.org_id;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON follow_ups TO obd_app;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON follow_ups FROM anon, authenticated;
  END IF;
END
$$;--> statement-breakpoint
ALTER TABLE follow_ups ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE follow_ups FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY follow_ups_tenant ON follow_ups TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());
