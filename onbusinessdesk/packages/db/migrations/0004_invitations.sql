CREATE TABLE "invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"email" text NOT NULL,
	"role_key" text NOT NULL,
	"token_hash" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"invited_by" uuid NOT NULL,
	"accepted_by" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invitations_status_chk" CHECK ("invitations"."status" in ('pending','accepted','revoked')),
	CONSTRAINT "invitations_role_key_chk" CHECK ("invitations"."role_key" in ('owner','admin','finance_manager','project_manager','member','viewer'))
);
--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "plan_key" text DEFAULT 'starter' NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "seat_limit" integer DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "invitations_one_pending_per_email_uq" ON "invitations" USING btree ("org_id","email") WHERE "invitations"."status" = 'pending';