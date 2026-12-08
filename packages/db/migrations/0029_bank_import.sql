CREATE TABLE "bank_imports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"account_name" text NOT NULL,
	"file_name" text NOT NULL,
	"status" text DEFAULT 'mapping' NOT NULL,
	"raw_csv" text,
	"mapping" jsonb,
	"line_count" integer DEFAULT 0 NOT NULL,
	"skipped_count" integer DEFAULT 0 NOT NULL,
	"first_date" date,
	"last_date" date,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bank_imports_status_chk" CHECK ("bank_imports"."status" in ('mapping','imported')),
	CONSTRAINT "bank_imports_account_chk" CHECK (length("bank_imports"."account_name") between 2 and 80),
	CONSTRAINT "bank_imports_csv_size_chk" CHECK (length("bank_imports"."raw_csv") <= 2000000)
);
--> statement-breakpoint
CREATE TABLE "bank_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"import_id" uuid NOT NULL,
	"line_date" date NOT NULL,
	"description" text NOT NULL,
	"amount_minor" bigint NOT NULL,
	"balance_minor" bigint,
	"fingerprint" text NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"match_type" text,
	"match_id" uuid,
	"handled_by" uuid,
	"handled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bank_lines_amount_chk" CHECK ("bank_lines"."amount_minor" <> 0),
	CONSTRAINT "bank_lines_status_chk" CHECK ("bank_lines"."status" in ('new','matched','recorded','ignored')),
	CONSTRAINT "bank_lines_match_chk" CHECK (("bank_lines"."match_type" is null) = ("bank_lines"."match_id" is null) and ("bank_lines"."match_type" is null or "bank_lines"."match_type" in ('invoice_payment','finance_entry')) and (("bank_lines"."status" in ('matched','recorded')) = ("bank_lines"."match_id" is not null)))
);
--> statement-breakpoint
ALTER TABLE "bank_imports" ADD CONSTRAINT "bank_imports_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_lines" ADD CONSTRAINT "bank_lines_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_lines" ADD CONSTRAINT "bank_lines_import_id_bank_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."bank_imports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bank_imports_org_idx" ON "bank_imports" USING btree ("org_id","created_at");--> statement-breakpoint
CREATE INDEX "bank_lines_import_idx" ON "bank_lines" USING btree ("import_id","line_date");--> statement-breakpoint
CREATE UNIQUE INDEX "bank_lines_fingerprint_uq" ON "bank_lines" USING btree ("org_id","fingerprint");--> statement-breakpoint
CREATE UNIQUE INDEX "bank_lines_match_uq" ON "bank_lines" USING btree ("match_type","match_id") WHERE "bank_lines"."match_id" is not null;--> statement-breakpoint
-- Same tenant rules as every other business table (see 0001_rls.sql).
GRANT SELECT, INSERT, UPDATE, DELETE ON bank_imports, bank_lines TO obd_app;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON bank_imports, bank_lines FROM anon, authenticated;
  END IF;
END
$$;--> statement-breakpoint
ALTER TABLE bank_imports ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE bank_imports FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY bank_imports_tenant ON bank_imports TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());--> statement-breakpoint
ALTER TABLE bank_lines ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE bank_lines FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY bank_lines_tenant ON bank_lines TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());
