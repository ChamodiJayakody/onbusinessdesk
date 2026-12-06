CREATE TABLE "invoice_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'standard' NOT NULL,
	"title" text DEFAULT 'Invoice' NOT NULL,
	"accent_color" text,
	"show_logo" boolean DEFAULT true NOT NULL,
	"show_amount_in_words" boolean DEFAULT false NOT NULL,
	"default_notes" text,
	"footer" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoice_templates_kind_chk" CHECK ("invoice_templates"."kind" in ('standard','lk_vat')),
	CONSTRAINT "invoice_templates_accent_chk" CHECK ("invoice_templates"."accent_color" ~ '^#[0-9a-fA-F]{6}$'),
	CONSTRAINT "invoice_templates_name_chk" CHECK (length("invoice_templates"."name") between 2 and 60)
);
--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "address" text;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "tin" text;--> statement-breakpoint
ALTER TABLE "invoice_counters" ADD COLUMN "last_tax_number" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "supply_date" date;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "template" text DEFAULT 'standard' NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "template_snapshot" jsonb;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "tax_invoice" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "seller_name" text;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "seller_tin" text;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "seller_address" text;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "seller_phone" text;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "buyer_name" text;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "buyer_tin" text;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "buyer_address" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "vat_registered" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "tin" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "address" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "invoice_series_code" text DEFAULT 'MAIN' NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "default_invoice_template" text DEFAULT 'standard' NOT NULL;--> statement-breakpoint
ALTER TABLE "invoice_templates" ADD CONSTRAINT "invoice_templates_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "invoice_templates_org_idx" ON "invoice_templates" USING btree ("org_id");--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_tin_chk" CHECK ("contacts"."tin" ~ '^[0-9]{9}$');--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_tin_chk" CHECK ("organizations"."tin" ~ '^[0-9]{9}$');--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_series_chk" CHECK ("organizations"."invoice_series_code" ~ '^[A-Z0-9]{1,15}$');--> statement-breakpoint
-- The frozen tax invoice details join the fields an issued invoice can never change (see 0013).
CREATE OR REPLACE FUNCTION invoices_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'Only draft invoices can be deleted' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.status = 'void' THEN
    RAISE EXCEPTION 'A void invoice cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status <> 'draft' AND (
    NEW.org_id, NEW.number, NEW.contact_id, NEW.project_id, NEW.issue_date, NEW.due_date,
    NEW.currency, NEW.notes, NEW.subtotal_minor, NEW.tax_minor, NEW.total_minor,
    NEW.created_by, NEW.issued_at, NEW.issued_by, NEW.created_at,
    NEW.supply_date, NEW.template, NEW.template_snapshot, NEW.tax_invoice, NEW.seller_name, NEW.seller_tin, NEW.seller_address,
    NEW.seller_phone, NEW.buyer_name, NEW.buyer_tin, NEW.buyer_address
  ) IS DISTINCT FROM (
    OLD.org_id, OLD.number, OLD.contact_id, OLD.project_id, OLD.issue_date, OLD.due_date,
    OLD.currency, OLD.notes, OLD.subtotal_minor, OLD.tax_minor, OLD.total_minor,
    OLD.created_by, OLD.issued_at, OLD.issued_by, OLD.created_at,
    OLD.supply_date, OLD.template, OLD.template_snapshot, OLD.tax_invoice, OLD.seller_name, OLD.seller_tin, OLD.seller_address,
    OLD.seller_phone, OLD.buyer_name, OLD.buyer_tin, OLD.buyer_address
  ) THEN
    RAISE EXCEPTION 'An issued invoice cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status = 'draft' AND OLD.status <> 'draft' THEN
    RAISE EXCEPTION 'An issued invoice cannot go back to draft' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
-- Same tenant rules as every other business table (see 0001_rls.sql).
GRANT SELECT, INSERT, UPDATE, DELETE ON invoice_templates TO obd_app;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON invoice_templates FROM anon, authenticated;
  END IF;
END
$$;--> statement-breakpoint
ALTER TABLE invoice_templates ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE invoice_templates FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY invoice_templates_tenant ON invoice_templates TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());
