CREATE TABLE "counter_receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"contact_id" uuid,
	"payment_method" text DEFAULT 'cash' NOT NULL,
	"subtotal_minor" bigint NOT NULL,
	"discount_minor" bigint DEFAULT 0 NOT NULL,
	"total_minor" bigint NOT NULL,
	"tendered_minor" bigint,
	"currency" char(3) NOT NULL,
	"sold_on" date NOT NULL,
	"note" text,
	"finance_entry_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"undone_at" timestamp with time zone,
	"undone_by" uuid,
	CONSTRAINT "counter_receipts_method_chk" CHECK ("counter_receipts"."payment_method" in ('cash','card','bank_transfer','online','other')),
	CONSTRAINT "counter_receipts_money_chk" CHECK ("counter_receipts"."subtotal_minor" >= 0 and "counter_receipts"."discount_minor" >= 0 and "counter_receipts"."discount_minor" <= "counter_receipts"."subtotal_minor" and "counter_receipts"."total_minor" = "counter_receipts"."subtotal_minor" - "counter_receipts"."discount_minor" and ("counter_receipts"."tendered_minor" is null or "counter_receipts"."tendered_minor" >= "counter_receipts"."total_minor")),
	CONSTRAINT "counter_receipts_note_chk" CHECK (length("counter_receipts"."note") <= 300)
);
--> statement-breakpoint
ALTER TABLE "stock_moves" DROP CONSTRAINT "stock_moves_kind_chk";--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD COLUMN "item_id" uuid;--> statement-breakpoint
ALTER TABLE "item_sales" ADD COLUMN "receipt_id" uuid;--> statement-breakpoint
-- every sale made before baskets becomes a one-line receipt, numbered in the order it was made
UPDATE "item_sales" SET "receipt_id" = gen_random_uuid();--> statement-breakpoint
INSERT INTO "counter_receipts" ("id", "org_id", "seq", "payment_method", "subtotal_minor", "discount_minor", "total_minor", "currency", "sold_on", "finance_entry_id", "created_by", "created_at", "undone_at", "undone_by")
SELECT "receipt_id", "org_id", row_number() OVER (PARTITION BY "org_id" ORDER BY "created_at", "id"), 'cash', "total_minor", 0, "total_minor", "currency", "sold_on", "finance_entry_id", "created_by", "created_at", "undone_at", "undone_by"
FROM "item_sales";--> statement-breakpoint
ALTER TABLE "item_sales" ALTER COLUMN "receipt_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "item_sales" ADD COLUMN "line" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "quote_lines" ADD COLUMN "item_id" uuid;--> statement-breakpoint
ALTER TABLE "stock_moves" ADD COLUMN "invoice_id" uuid;--> statement-breakpoint
ALTER TABLE "counter_receipts" ADD CONSTRAINT "counter_receipts_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "counter_receipts" ADD CONSTRAINT "counter_receipts_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "counter_receipts" ADD CONSTRAINT "counter_receipts_finance_entry_id_finance_entries_id_fk" FOREIGN KEY ("finance_entry_id") REFERENCES "public"."finance_entries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "counter_receipts_org_seq_uq" ON "counter_receipts" USING btree ("org_id","seq");--> statement-breakpoint
CREATE INDEX "counter_receipts_org_day_idx" ON "counter_receipts" USING btree ("org_id","sold_on");--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_sales" ADD CONSTRAINT "item_sales_receipt_id_counter_receipts_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."counter_receipts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_lines" ADD CONSTRAINT "quote_lines_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_moves" ADD CONSTRAINT "stock_moves_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "item_sales_receipt_idx" ON "item_sales" USING btree ("receipt_id");--> statement-breakpoint
CREATE INDEX "stock_moves_invoice_idx" ON "stock_moves" USING btree ("invoice_id");--> statement-breakpoint
ALTER TABLE "stock_moves" ADD CONSTRAINT "stock_moves_kind_chk" CHECK ("stock_moves"."kind" in ('in','sale','undo','adjust','invoice'));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON counter_receipts TO obd_app;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON counter_receipts FROM anon, authenticated;
  END IF;
END
$$;--> statement-breakpoint
ALTER TABLE counter_receipts ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE counter_receipts FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY counter_receipts_tenant ON counter_receipts TO obd_app
  USING (org_id = app_org_id())
  WITH CHECK (org_id = app_org_id());
