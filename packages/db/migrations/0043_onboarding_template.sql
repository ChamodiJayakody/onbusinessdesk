CREATE TABLE "onboarding_template_steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"label" text NOT NULL,
	"owner" text DEFAULT 'hr' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "onboarding_template_steps_label_chk" CHECK (length(trim("onboarding_template_steps"."label")) between 1 and 160),
	CONSTRAINT "onboarding_template_steps_owner_chk" CHECK ("onboarding_template_steps"."owner" in ('hr','person'))
);
--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "onboarding_auto" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "onboarding_custom" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "onboarding_template_steps" ADD CONSTRAINT "onboarding_template_steps_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "onboarding_template_steps_org_idx" ON "onboarding_template_steps" USING btree ("org_id","position");
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON onboarding_template_steps TO obd_app;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON onboarding_template_steps FROM anon, authenticated;
  END IF;
END
$$;--> statement-breakpoint
ALTER TABLE onboarding_template_steps ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE onboarding_template_steps FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY onboarding_template_steps_tenant ON onboarding_template_steps TO obd_app
  USING (org_id = app_org_id())
  WITH CHECK (org_id = app_org_id());
