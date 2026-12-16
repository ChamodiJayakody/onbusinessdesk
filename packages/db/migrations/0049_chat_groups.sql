CREATE TABLE "chat_group_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chat_conversations" DROP CONSTRAINT "chat_conversations_kind_chk";--> statement-breakpoint
ALTER TABLE "chat_conversations" DROP CONSTRAINT "chat_conversations_shape_chk";--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD COLUMN "title" text;--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD COLUMN "created_by" uuid;--> statement-breakpoint
ALTER TABLE "chat_group_members" ADD CONSTRAINT "chat_group_members_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_group_members" ADD CONSTRAINT "chat_group_members_conversation_id_chat_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."chat_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_group_members" ADD CONSTRAINT "chat_group_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "chat_group_members_uq" ON "chat_group_members" USING btree ("conversation_id","user_id");--> statement-breakpoint
CREATE INDEX "chat_group_members_user_idx" ON "chat_group_members" USING btree ("org_id","user_id");--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_kind_chk" CHECK ("chat_conversations"."kind" in ('general','project','direct','group'));--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_shape_chk" CHECK (("chat_conversations"."kind" = 'general' and "chat_conversations"."project_id" is null and "chat_conversations"."dm_user_a" is null)
       or ("chat_conversations"."kind" = 'project' and "chat_conversations"."project_id" is not null and "chat_conversations"."dm_user_a" is null)
       or ("chat_conversations"."kind" = 'direct' and "chat_conversations"."project_id" is null and "chat_conversations"."dm_user_a" is not null and "chat_conversations"."dm_user_b" is not null and "chat_conversations"."dm_user_a" < "chat_conversations"."dm_user_b")
       or ("chat_conversations"."kind" = 'group' and "chat_conversations"."project_id" is null and "chat_conversations"."dm_user_a" is null and "chat_conversations"."title" is not null));--> statement-breakpoint
-- Same tenant rules as every other business table (see 0001_rls.sql).
GRANT SELECT, INSERT, UPDATE, DELETE ON chat_group_members TO obd_app;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON chat_group_members FROM anon, authenticated;
  END IF;
END
$$;--> statement-breakpoint
ALTER TABLE chat_group_members ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE chat_group_members FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY chat_group_members_tenant ON chat_group_members TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());
