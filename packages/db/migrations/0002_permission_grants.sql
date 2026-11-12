CREATE TABLE "member_permission_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"permission_key" text NOT NULL,
	"granted_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "member_permission_grants" ADD CONSTRAINT "member_permission_grants_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_permission_grants" ADD CONSTRAINT "member_permission_grants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "member_grants_org_user_perm_uq" ON "member_permission_grants" USING btree ("org_id","user_id","permission_key");--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_role_key_chk" CHECK ("memberships"."role_key" in ('owner','admin','finance_manager','project_manager','member','viewer'));--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_status_chk" CHECK ("memberships"."status" in ('active','disabled'));