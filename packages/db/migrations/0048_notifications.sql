CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"href" text NOT NULL,
	"actor_user_id" uuid,
	"dedupe_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone,
	CONSTRAINT "notifications_title_chk" CHECK (length("notifications"."title") between 1 and 200),
	CONSTRAINT "notifications_body_chk" CHECK (length("notifications"."body") <= 300),
	CONSTRAINT "notifications_href_chk" CHECK ("notifications"."href" like '/%')
);
--> statement-breakpoint
CREATE TABLE "org_daily_runs" (
	"org_id" uuid PRIMARY KEY NOT NULL,
	"ran_on" date NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "daily_email" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_daily_runs" ADD CONSTRAINT "org_daily_runs_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notifications_inbox_idx" ON "notifications" USING btree ("org_id","user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_dedupe_uq" ON "notifications" USING btree ("org_id","user_id","dedupe_key") WHERE "notifications"."dedupe_key" is not null;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON notifications, org_daily_runs TO obd_app;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON notifications, org_daily_runs FROM anon, authenticated;
  END IF;
END
$$;--> statement-breakpoint
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE notifications FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- anyone in the business may notify a teammate; only the person sees, reads or clears their own
CREATE POLICY notifications_create ON notifications FOR INSERT TO obd_app
  WITH CHECK (org_id = app_org_id());--> statement-breakpoint
CREATE POLICY notifications_own_read ON notifications FOR SELECT TO obd_app
  USING (org_id = app_org_id() AND user_id = app_user_id());--> statement-breakpoint
CREATE POLICY notifications_own_update ON notifications FOR UPDATE TO obd_app
  USING (org_id = app_org_id() AND user_id = app_user_id())
  WITH CHECK (org_id = app_org_id() AND user_id = app_user_id());--> statement-breakpoint
CREATE POLICY notifications_own_delete ON notifications FOR DELETE TO obd_app
  USING (org_id = app_org_id() AND user_id = app_user_id());--> statement-breakpoint
ALTER TABLE org_daily_runs ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE org_daily_runs FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY org_daily_runs_tenant ON org_daily_runs TO obd_app
  USING (org_id = app_org_id())
  WITH CHECK (org_id = app_org_id());--> statement-breakpoint
-- the once-a-day job (the morning email) needs the list of businesses, and nothing else from
-- outside one business: this function gives only their ids
CREATE OR REPLACE FUNCTION daily_job_org_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT id FROM organizations ORDER BY created_at $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION daily_job_org_ids() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION daily_job_org_ids() TO obd_app;
