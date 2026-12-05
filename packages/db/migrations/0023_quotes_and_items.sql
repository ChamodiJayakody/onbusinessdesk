CREATE TABLE "items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"kind" text DEFAULT 'service' NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"unit" text,
	"unit_price_minor" bigint NOT NULL,
	"tax_rate_bp" integer DEFAULT 0 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "items_kind_chk" CHECK ("items"."kind" in ('service','product')),
	CONSTRAINT "items_values_chk" CHECK ("items"."unit_price_minor" >= 0 and "items"."tax_rate_bp" between 0 and 10000 and length("items"."name") between 1 and 120)
);
--> statement-breakpoint
CREATE TABLE "quote_counters" (
	"org_id" uuid PRIMARY KEY NOT NULL,
	"last_number" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "quote_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"quote_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"description" text NOT NULL,
	"quantity_hundredths" bigint NOT NULL,
	"unit_price_minor" bigint NOT NULL,
	"tax_rate_bp" integer DEFAULT 0 NOT NULL,
	"subtotal_minor" bigint NOT NULL,
	"tax_minor" bigint NOT NULL,
	CONSTRAINT "quote_lines_values_chk" CHECK ("quote_lines"."quantity_hundredths" > 0 and "quote_lines"."unit_price_minor" >= 0 and "quote_lines"."tax_rate_bp" between 0 and 10000 and "quote_lines"."subtotal_minor" >= 0 and "quote_lines"."tax_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "quotes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"number" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"contact_id" uuid NOT NULL,
	"project_id" uuid,
	"issue_date" date,
	"valid_until" date NOT NULL,
	"currency" char(3) NOT NULL,
	"notes" text,
	"subtotal_minor" bigint DEFAULT 0 NOT NULL,
	"tax_minor" bigint DEFAULT 0 NOT NULL,
	"total_minor" bigint DEFAULT 0 NOT NULL,
	"invoice_id" uuid,
	"created_by" uuid NOT NULL,
	"sent_at" timestamp with time zone,
	"sent_by" uuid,
	"decided_at" timestamp with time zone,
	"decided_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quotes_status_chk" CHECK ("quotes"."status" in ('draft','sent','accepted','declined')),
	CONSTRAINT "quotes_number_chk" CHECK (("quotes"."status" = 'draft') = ("quotes"."number" is null)),
	CONSTRAINT "quotes_amounts_chk" CHECK ("quotes"."subtotal_minor" >= 0 and "quotes"."tax_minor" >= 0 and "quotes"."total_minor" = "quotes"."subtotal_minor" + "quotes"."tax_minor")
);
--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_counters" ADD CONSTRAINT "quote_counters_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_lines" ADD CONSTRAINT "quote_lines_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_lines" ADD CONSTRAINT "quote_lines_quote_id_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."quotes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "items_org_idx" ON "items" USING btree ("org_id");--> statement-breakpoint
CREATE UNIQUE INDEX "items_org_name_uq" ON "items" USING btree ("org_id",lower("name"));--> statement-breakpoint
CREATE INDEX "quote_lines_quote_idx" ON "quote_lines" USING btree ("quote_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "quotes_org_number_uq" ON "quotes" USING btree ("org_id","number");--> statement-breakpoint
CREATE INDEX "quotes_org_status_idx" ON "quotes" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "quotes_contact_idx" ON "quotes" USING btree ("contact_id");--> statement-breakpoint
CREATE INDEX "quotes_project_idx" ON "quotes" USING btree ("project_id");--> statement-breakpoint
-- Same tenant rules as every other business table (see 0001_rls.sql).
GRANT SELECT, INSERT, UPDATE, DELETE ON items, quotes, quote_lines TO obd_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON quote_counters TO obd_app;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON items, quotes, quote_lines, quote_counters FROM anon, authenticated;
  END IF;
END
$$;--> statement-breakpoint
ALTER TABLE items ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE items FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE quotes ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE quotes FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE quote_lines ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE quote_lines FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE quote_counters ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE quote_counters FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY items_tenant ON items TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());--> statement-breakpoint
CREATE POLICY quotes_tenant ON quotes TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());--> statement-breakpoint
CREATE POLICY quote_lines_tenant ON quote_lines TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());--> statement-breakpoint
CREATE POLICY quote_counters_tenant ON quote_counters TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());--> statement-breakpoint
-- A sent quote is what the client saw: its number, client, dates, notes and amounts never change.
-- Afterwards only the decision (accepted / declined) and the link to its invoice may change.
-- Only drafts can be deleted.
CREATE FUNCTION quotes_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'Only draft quotes can be deleted' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.status <> 'draft' AND (
    NEW.org_id, NEW.number, NEW.contact_id, NEW.project_id, NEW.issue_date, NEW.valid_until,
    NEW.currency, NEW.notes, NEW.subtotal_minor, NEW.tax_minor, NEW.total_minor,
    NEW.created_by, NEW.sent_at, NEW.sent_by, NEW.created_at
  ) IS DISTINCT FROM (
    OLD.org_id, OLD.number, OLD.contact_id, OLD.project_id, OLD.issue_date, OLD.valid_until,
    OLD.currency, OLD.notes, OLD.subtotal_minor, OLD.tax_minor, OLD.total_minor,
    OLD.created_by, OLD.sent_at, OLD.sent_by, OLD.created_at
  ) THEN
    RAISE EXCEPTION 'A sent quote cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status = 'draft' AND OLD.status <> 'draft' THEN
    RAISE EXCEPTION 'A sent quote cannot go back to draft' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER quotes_guard BEFORE UPDATE OR DELETE ON quotes
  FOR EACH ROW EXECUTE FUNCTION quotes_guard();--> statement-breakpoint
CREATE FUNCTION quote_lines_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  quote_status text;
BEGIN
  SELECT status INTO quote_status FROM quotes WHERE id = COALESCE(NEW.quote_id, OLD.quote_id);
  IF quote_status IS NOT NULL AND quote_status <> 'draft' THEN
    RAISE EXCEPTION 'Lines of a sent quote cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER quote_lines_guard BEFORE INSERT OR UPDATE OR DELETE ON quote_lines
  FOR EACH ROW EXECUTE FUNCTION quote_lines_guard();
