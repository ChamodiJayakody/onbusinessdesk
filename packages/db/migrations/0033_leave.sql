CREATE TABLE "leave_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"half_day" text,
	"half_days" integer NOT NULL,
	"reason" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "leave_requests_type_chk" CHECK ("leave_requests"."type" in ('annual','casual','sick','unpaid','other')),
	CONSTRAINT "leave_requests_status_chk" CHECK ("leave_requests"."status" in ('pending','approved','declined','cancelled')),
	CONSTRAINT "leave_requests_dates_chk" CHECK ("leave_requests"."end_date" >= "leave_requests"."start_date"),
	CONSTRAINT "leave_requests_half_chk" CHECK ("leave_requests"."half_day" is null or ("leave_requests"."half_day" in ('am','pm') and "leave_requests"."end_date" = "leave_requests"."start_date")),
	CONSTRAINT "leave_requests_days_chk" CHECK ("leave_requests"."half_days" between 1 and 400),
	CONSTRAINT "leave_requests_reason_chk" CHECK (length("leave_requests"."reason") <= 1000),
	CONSTRAINT "leave_requests_note_chk" CHECK (length("leave_requests"."decision_note") <= 500),
	CONSTRAINT "leave_requests_decided_chk" CHECK ("leave_requests"."status" = 'cancelled' or ("leave_requests"."status" in ('approved','declined')) = ("leave_requests"."decided_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "leave_allowances" jsonb DEFAULT '{"annual":14,"casual":7,"sick":7}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "work_week" text DEFAULT 'mon_fri' NOT NULL;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "leave_requests_org_user_idx" ON "leave_requests" USING btree ("org_id","user_id","start_date");--> statement-breakpoint
CREATE INDEX "leave_requests_org_dates_idx" ON "leave_requests" USING btree ("org_id","start_date","end_date");--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_work_week_chk" CHECK ("organizations"."work_week" in ('mon_fri','mon_sat_half','mon_sat'));--> statement-breakpoint
-- Same tenant rules as every other business table (see 0001_rls.sql).
GRANT SELECT, INSERT, UPDATE, DELETE ON leave_requests TO obd_app;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON leave_requests FROM anon, authenticated;
  END IF;
END
$$;--> statement-breakpoint
ALTER TABLE leave_requests ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE leave_requests FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY leave_requests_tenant ON leave_requests TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());
