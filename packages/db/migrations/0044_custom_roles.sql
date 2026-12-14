CREATE TABLE "custom_roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"permissions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "custom_roles_name_chk" CHECK (length(trim("custom_roles"."name")) between 1 and 40),
	CONSTRAINT "custom_roles_description_chk" CHECK (length("custom_roles"."description") <= 200)
);
--> statement-breakpoint
ALTER TABLE "invitations" ADD COLUMN "custom_role_id" uuid;--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "custom_role_id" uuid;--> statement-breakpoint
ALTER TABLE "custom_roles" ADD CONSTRAINT "custom_roles_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "custom_roles_org_name_uq" ON "custom_roles" USING btree ("org_id",lower("name"));--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_custom_role_id_custom_roles_id_fk" FOREIGN KEY ("custom_role_id") REFERENCES "public"."custom_roles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_custom_role_id_custom_roles_id_fk" FOREIGN KEY ("custom_role_id") REFERENCES "public"."custom_roles"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
-- a custom role sits on top of the built-in Member role
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_custom_role_member_chk" CHECK ("custom_role_id" IS NULL OR "role_key" = 'member');--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_custom_role_member_chk" CHECK ("custom_role_id" IS NULL OR "role_key" = 'member');--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON custom_roles TO obd_app;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON custom_roles FROM anon, authenticated;
  END IF;
END
$$;--> statement-breakpoint
ALTER TABLE custom_roles ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE custom_roles FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- read: in the current business, or the name of my own role in my other businesses (switcher)
CREATE POLICY custom_roles_read ON custom_roles FOR SELECT TO obd_app
  USING (
    org_id = app_org_id()
    OR id IN (SELECT m.custom_role_id FROM memberships m WHERE m.user_id = app_user_id())
  );--> statement-breakpoint
CREATE POLICY custom_roles_write ON custom_roles FOR INSERT TO obd_app
  WITH CHECK (org_id = app_org_id());--> statement-breakpoint
CREATE POLICY custom_roles_update ON custom_roles FOR UPDATE TO obd_app
  USING (org_id = app_org_id())
  WITH CHECK (org_id = app_org_id());--> statement-breakpoint
CREATE POLICY custom_roles_delete ON custom_roles FOR DELETE TO obd_app
  USING (org_id = app_org_id());
