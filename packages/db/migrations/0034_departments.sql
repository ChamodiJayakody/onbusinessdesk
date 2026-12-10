CREATE TABLE "departments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"manager_user_id" uuid,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "departments_key_chk" CHECK ("departments"."key" ~ '^[a-z][a-z0-9_-]{1,39}$'),
	CONSTRAINT "departments_name_chk" CHECK (length(trim("departments"."name")) between 1 and 60),
	CONSTRAINT "departments_admin_on_chk" CHECK ("departments"."key" <> 'admin' or "departments"."active")
);
--> statement-breakpoint
ALTER TABLE "organizations" DROP CONSTRAINT "organizations_departments_chk";--> statement-breakpoint
ALTER TABLE "departments" ADD CONSTRAINT "departments_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "departments" ADD CONSTRAINT "departments_manager_user_id_users_id_fk" FOREIGN KEY ("manager_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "departments_org_key_uq" ON "departments" USING btree ("org_id","key");--> statement-breakpoint
-- Every business gets a row per department template. Operations, Finance and IT keep the on/off
-- choice they had; templates without pages yet start switched on (hidden until they get pages).
INSERT INTO "departments" ("org_id", "key", "name", "active")
SELECT o.id, t.key, t.name,
       CASE WHEN t.key IN ('projects', 'finance', 'admin') THEN t.key = ANY(o.departments) OR t.key = 'admin' ELSE true END
FROM "organizations" o
CROSS JOIN (VALUES
  ('executive', 'Executive & Strategy'),
  ('projects', 'Operations'),
  ('sales', 'Sales & CRM'),
  ('marketing', 'Marketing & Growth'),
  ('people', 'People & HR'),
  ('support', 'Customer Support'),
  ('finance', 'Finance & Accounting'),
  ('admin', 'IT & Administration')
) AS t(key, name);--> statement-breakpoint
ALTER TABLE "organizations" DROP COLUMN "departments";--> statement-breakpoint
-- Tenant rules: rows of the current business, plus (read only) businesses I belong to, like
-- organizations, so the business list can build each one's sidebar.
GRANT SELECT, INSERT, UPDATE, DELETE ON departments TO obd_app;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON departments FROM anon, authenticated;
  END IF;
END
$$;--> statement-breakpoint
ALTER TABLE departments ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE departments FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY departments_tenant ON departments TO obd_app
  USING (
    org_id = app_org_id()
    OR EXISTS (SELECT 1 FROM memberships m WHERE m.org_id = departments.org_id AND m.user_id = app_user_id())
  )
  WITH CHECK (org_id = app_org_id());
