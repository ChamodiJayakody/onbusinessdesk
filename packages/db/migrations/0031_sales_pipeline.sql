CREATE TABLE "deals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"title" text NOT NULL,
	"contact_id" uuid,
	"lead_name" text,
	"lead_email" text,
	"lead_phone" text,
	"value_minor" bigint DEFAULT 0 NOT NULL,
	"currency" text NOT NULL,
	"stage" text DEFAULT 'lead' NOT NULL,
	"position" double precision DEFAULT 0 NOT NULL,
	"owner_id" uuid,
	"source" text,
	"expected_close_date" date,
	"next_step" text,
	"follow_up_date" date,
	"notes" text,
	"lost_reason" text,
	"closed_at" timestamp with time zone,
	"quote_id" uuid,
	"project_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deals_stage_chk" CHECK ("deals"."stage" in ('lead','contacted','proposal','negotiation','won','lost')),
	CONSTRAINT "deals_title_chk" CHECK (length("deals"."title") between 2 and 200),
	CONSTRAINT "deals_value_chk" CHECK ("deals"."value_minor" >= 0),
	CONSTRAINT "deals_notes_chk" CHECK (length("deals"."notes") <= 4000),
	CONSTRAINT "deals_source_chk" CHECK ("deals"."source" in ('referral','website','walk_in','phone','social','repeat','other')),
	CONSTRAINT "deals_who_chk" CHECK ("deals"."contact_id" is not null or "deals"."lead_name" is not null),
	CONSTRAINT "deals_closed_chk" CHECK (("deals"."stage" in ('won','lost')) = ("deals"."closed_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_quote_id_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."quotes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deals_org_stage_idx" ON "deals" USING btree ("org_id","stage","position");--> statement-breakpoint
CREATE INDEX "deals_contact_idx" ON "deals" USING btree ("contact_id");--> statement-breakpoint
-- Same tenant rules as every other business table (see 0001_rls.sql).
GRANT SELECT, INSERT, UPDATE, DELETE ON deals TO obd_app;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON deals FROM anon, authenticated;
  END IF;
END
$$;--> statement-breakpoint
ALTER TABLE deals ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE deals FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY deals_tenant ON deals TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());
