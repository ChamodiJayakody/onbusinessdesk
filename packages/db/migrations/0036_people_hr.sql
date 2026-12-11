CREATE TABLE "onboarding_checklists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "onboarding_steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"checklist_id" uuid NOT NULL,
	"label" text NOT NULL,
	"owner" text DEFAULT 'hr' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"done_at" timestamp with time zone,
	"done_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "onboarding_steps_label_chk" CHECK (length(trim("onboarding_steps"."label")) between 1 and 160),
	CONSTRAINT "onboarding_steps_owner_chk" CHECK ("onboarding_steps"."owner" in ('hr','person'))
);
--> statement-breakpoint
CREATE TABLE "public_holidays" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"date" date NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'public' NOT NULL,
	"day_off" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "public_holidays_name_chk" CHECK (length(trim("public_holidays"."name")) between 1 and 80),
	CONSTRAINT "public_holidays_kind_chk" CHECK ("public_holidays"."kind" in ('poya','public','mercantile','company'))
);
--> statement-breakpoint
CREATE TABLE "staff_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"job_title" text,
	"department_id" uuid,
	"manager_user_id" uuid,
	"employment_type" text,
	"start_date" date,
	"work_phone" text,
	"personal_phone" text,
	"personal_email" text,
	"home_address" text,
	"emergency_name" text,
	"emergency_relation" text,
	"emergency_phone" text,
	"hr_notes" text,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_profiles_type_chk" CHECK ("staff_profiles"."employment_type" is null or "staff_profiles"."employment_type" in ('full_time','part_time','contract','intern')),
	CONSTRAINT "staff_profiles_not_own_manager_chk" CHECK ("staff_profiles"."manager_user_id" is distinct from "staff_profiles"."user_id"),
	CONSTRAINT "staff_profiles_title_chk" CHECK (length("staff_profiles"."job_title") <= 80),
	CONSTRAINT "staff_profiles_short_chk" CHECK (greatest(length("staff_profiles"."work_phone"), length("staff_profiles"."personal_phone"), length("staff_profiles"."emergency_phone"), length("staff_profiles"."emergency_relation")) <= 40),
	CONSTRAINT "staff_profiles_mid_chk" CHECK (greatest(length("staff_profiles"."personal_email"), length("staff_profiles"."emergency_name")) <= 120),
	CONSTRAINT "staff_profiles_address_chk" CHECK (length("staff_profiles"."home_address") <= 300),
	CONSTRAINT "staff_profiles_notes_chk" CHECK (length("staff_profiles"."hr_notes") <= 2000)
);
--> statement-breakpoint
ALTER TABLE "onboarding_checklists" ADD CONSTRAINT "onboarding_checklists_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_checklists" ADD CONSTRAINT "onboarding_checklists_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_checklists" ADD CONSTRAINT "onboarding_checklists_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_steps" ADD CONSTRAINT "onboarding_steps_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_steps" ADD CONSTRAINT "onboarding_steps_checklist_id_onboarding_checklists_id_fk" FOREIGN KEY ("checklist_id") REFERENCES "public"."onboarding_checklists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_steps" ADD CONSTRAINT "onboarding_steps_done_by_users_id_fk" FOREIGN KEY ("done_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public_holidays" ADD CONSTRAINT "public_holidays_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_profiles" ADD CONSTRAINT "staff_profiles_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_profiles" ADD CONSTRAINT "staff_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_profiles" ADD CONSTRAINT "staff_profiles_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_profiles" ADD CONSTRAINT "staff_profiles_manager_user_id_users_id_fk" FOREIGN KEY ("manager_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_profiles" ADD CONSTRAINT "staff_profiles_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "onboarding_checklists_org_user_uq" ON "onboarding_checklists" USING btree ("org_id","user_id");--> statement-breakpoint
CREATE INDEX "onboarding_steps_checklist_idx" ON "onboarding_steps" USING btree ("checklist_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "public_holidays_org_date_name_uq" ON "public_holidays" USING btree ("org_id","date","name");--> statement-breakpoint
CREATE UNIQUE INDEX "staff_profiles_org_user_uq" ON "staff_profiles" USING btree ("org_id","user_id");--> statement-breakpoint
CREATE INDEX "staff_profiles_org_manager_idx" ON "staff_profiles" USING btree ("org_id","manager_user_id");--> statement-breakpoint
-- People & HR now has pages (Leave moves there from Operations), so each business keeps the same
-- on/off choice it had for Operations.
UPDATE departments p SET active = o.active, updated_at = now()
FROM departments o
WHERE p.key = 'people' AND o.key = 'projects' AND o.org_id = p.org_id;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON staff_profiles TO obd_app;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON staff_profiles FROM anon, authenticated;
  END IF;
END
$$;--> statement-breakpoint
ALTER TABLE staff_profiles ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE staff_profiles FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY staff_profiles_tenant ON staff_profiles TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public_holidays TO obd_app;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public_holidays FROM anon, authenticated;
  END IF;
END
$$;--> statement-breakpoint
ALTER TABLE public_holidays ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public_holidays FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY public_holidays_tenant ON public_holidays TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON onboarding_checklists TO obd_app;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON onboarding_checklists FROM anon, authenticated;
  END IF;
END
$$;--> statement-breakpoint
ALTER TABLE onboarding_checklists ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE onboarding_checklists FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY onboarding_checklists_tenant ON onboarding_checklists TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON onboarding_steps TO obd_app;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON onboarding_steps FROM anon, authenticated;
  END IF;
END
$$;--> statement-breakpoint
ALTER TABLE onboarding_steps ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE onboarding_steps FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY onboarding_steps_tenant ON onboarding_steps TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());
