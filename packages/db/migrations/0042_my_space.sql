CREATE TABLE "personal_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "personal_notes_title_chk" CHECK (length("personal_notes"."title") between 1 and 120),
	CONSTRAINT "personal_notes_body_chk" CHECK (length("personal_notes"."body") <= 20000)
);
--> statement-breakpoint
CREATE TABLE "personal_todos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"text" text NOT NULL,
	"due_on" date,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "personal_todos_text_chk" CHECK (length("personal_todos"."text") between 1 and 300)
);
--> statement-breakpoint
ALTER TABLE "personal_notes" ADD CONSTRAINT "personal_notes_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_notes" ADD CONSTRAINT "personal_notes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_todos" ADD CONSTRAINT "personal_todos_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_todos" ADD CONSTRAINT "personal_todos_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "personal_notes_owner_idx" ON "personal_notes" USING btree ("org_id","user_id");--> statement-breakpoint
CREATE INDEX "personal_todos_owner_idx" ON "personal_todos" USING btree ("org_id","user_id");
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON personal_todos TO obd_app;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON personal_todos FROM anon, authenticated;
  END IF;
END
$$;--> statement-breakpoint
ALTER TABLE personal_todos ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE personal_todos FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- private: only the person who wrote it, in the current business
CREATE POLICY personal_todos_owner ON personal_todos TO obd_app
  USING (org_id = app_org_id() AND user_id = app_user_id())
  WITH CHECK (org_id = app_org_id() AND user_id = app_user_id());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON personal_notes TO obd_app;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON personal_notes FROM anon, authenticated;
  END IF;
END
$$;--> statement-breakpoint
ALTER TABLE personal_notes ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE personal_notes FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- private: only the person who wrote it, in the current business
CREATE POLICY personal_notes_owner ON personal_notes TO obd_app
  USING (org_id = app_org_id() AND user_id = app_user_id())
  WITH CHECK (org_id = app_org_id() AND user_id = app_user_id());
