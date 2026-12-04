CREATE TABLE "task_assignees" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"task_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "task_comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"task_id" uuid NOT NULL,
	"author_id" uuid,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "task_comments_body_chk" CHECK (length("task_comments"."body") between 1 and 4000)
);
--> statement-breakpoint
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_status_chk";--> statement-breakpoint
DROP INDEX "tasks_org_assignee_status_idx";--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "number" integer;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "priority" text DEFAULT 'medium' NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "tag" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "progress" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "estimate_minutes" integer;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "reporter_id" uuid;--> statement-breakpoint
ALTER TABLE "task_assignees" ADD CONSTRAINT "task_assignees_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_assignees" ADD CONSTRAINT "task_assignees_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_assignees" ADD CONSTRAINT "task_assignees_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_comments" ADD CONSTRAINT "task_comments_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_comments" ADD CONSTRAINT "task_comments_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_comments" ADD CONSTRAINT "task_comments_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "task_assignees_task_user_uq" ON "task_assignees" USING btree ("task_id","user_id");--> statement-breakpoint
CREATE INDEX "task_assignees_org_user_idx" ON "task_assignees" USING btree ("org_id","user_id");--> statement-breakpoint
CREATE INDEX "task_comments_task_idx" ON "task_comments" USING btree ("task_id");--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_reporter_id_users_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Existing tasks get numbers 1, 2, 3… per business, oldest first.
UPDATE "tasks" t SET "number" = n.rn
  FROM (SELECT id, row_number() OVER (PARTITION BY org_id ORDER BY created_at, id) AS rn FROM "tasks") n
  WHERE n.id = t.id;--> statement-breakpoint
ALTER TABLE "tasks" ALTER COLUMN "number" SET NOT NULL;--> statement-breakpoint
-- The person who created a task is its reporter until someone changes it.
UPDATE "tasks" SET "reporter_id" = "created_by"
  WHERE EXISTS (SELECT 1 FROM "users" u WHERE u.id = "tasks"."created_by");--> statement-breakpoint
CREATE UNIQUE INDEX "tasks_org_number_uq" ON "tasks" USING btree ("org_id","number");--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_priority_chk" CHECK ("tasks"."priority" in ('low','medium','high','urgent'));--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_tag_chk" CHECK ("tasks"."tag" in ('dev','qa'));--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_progress_chk" CHECK ("tasks"."progress" between 0 and 100);--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_estimate_chk" CHECK ("tasks"."estimate_minutes" between 0 and 100000);--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_status_chk" CHECK ("tasks"."status" in ('todo','in_progress','in_review','done'));--> statement-breakpoint
-- The one assignee each task had becomes its first entry in the new list of assignees.
INSERT INTO "task_assignees" ("org_id", "task_id", "user_id")
  SELECT "org_id", "id", "assignee_id" FROM "tasks" WHERE "assignee_id" IS NOT NULL;--> statement-breakpoint
-- Same tenant rules as every other business table (see 0001_rls.sql).
GRANT SELECT, INSERT, UPDATE, DELETE ON task_assignees, task_comments TO obd_app;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON task_assignees, task_comments FROM anon, authenticated;
  END IF;
END
$$;--> statement-breakpoint
ALTER TABLE task_assignees ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE task_assignees FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY task_assignees_tenant ON task_assignees TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());--> statement-breakpoint
ALTER TABLE task_comments ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE task_comments FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY task_comments_tenant ON task_comments TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());
