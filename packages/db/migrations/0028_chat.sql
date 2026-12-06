CREATE TABLE "chat_conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"project_id" uuid,
	"dm_user_a" uuid,
	"dm_user_b" uuid,
	"last_message_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chat_conversations_kind_chk" CHECK ("chat_conversations"."kind" in ('general','project','direct')),
	CONSTRAINT "chat_conversations_shape_chk" CHECK (("chat_conversations"."kind" = 'general' and "chat_conversations"."project_id" is null and "chat_conversations"."dm_user_a" is null)
       or ("chat_conversations"."kind" = 'project' and "chat_conversations"."project_id" is not null and "chat_conversations"."dm_user_a" is null)
       or ("chat_conversations"."kind" = 'direct' and "chat_conversations"."project_id" is null and "chat_conversations"."dm_user_a" is not null and "chat_conversations"."dm_user_b" is not null and "chat_conversations"."dm_user_a" < "chat_conversations"."dm_user_b"))
);
--> statement-breakpoint
CREATE TABLE "chat_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"author_id" uuid NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"edited_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "chat_messages_body_chk" CHECK (length("chat_messages"."body") <= 4000)
);
--> statement-breakpoint
CREATE TABLE "chat_reads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"last_read_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_dm_user_a_users_id_fk" FOREIGN KEY ("dm_user_a") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_dm_user_b_users_id_fk" FOREIGN KEY ("dm_user_b") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_conversation_id_chat_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."chat_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_reads" ADD CONSTRAINT "chat_reads_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_reads" ADD CONSTRAINT "chat_reads_conversation_id_chat_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."chat_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_reads" ADD CONSTRAINT "chat_reads_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "chat_conversations_general_uq" ON "chat_conversations" USING btree ("org_id") WHERE "chat_conversations"."kind" = 'general';--> statement-breakpoint
CREATE UNIQUE INDEX "chat_conversations_project_uq" ON "chat_conversations" USING btree ("project_id") WHERE "chat_conversations"."kind" = 'project';--> statement-breakpoint
CREATE UNIQUE INDEX "chat_conversations_direct_uq" ON "chat_conversations" USING btree ("org_id","dm_user_a","dm_user_b") WHERE "chat_conversations"."kind" = 'direct';--> statement-breakpoint
CREATE INDEX "chat_messages_conversation_idx" ON "chat_messages" USING btree ("conversation_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "chat_reads_uq" ON "chat_reads" USING btree ("conversation_id","user_id");--> statement-breakpoint
CREATE INDEX "chat_reads_user_idx" ON "chat_reads" USING btree ("org_id","user_id");--> statement-breakpoint
-- Same tenant rules as every other business table (see 0001_rls.sql).
GRANT SELECT, INSERT, UPDATE, DELETE ON chat_conversations, chat_messages, chat_reads TO obd_app;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON chat_conversations, chat_messages, chat_reads FROM anon, authenticated;
  END IF;
END
$$;--> statement-breakpoint
ALTER TABLE chat_conversations ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE chat_conversations FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY chat_conversations_tenant ON chat_conversations TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());--> statement-breakpoint
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE chat_messages FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY chat_messages_tenant ON chat_messages TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());--> statement-breakpoint
ALTER TABLE chat_reads ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE chat_reads FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY chat_reads_tenant ON chat_reads TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());
