CREATE TABLE "item_sales" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"unit_price_minor" bigint NOT NULL,
	"total_minor" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	"sold_on" date NOT NULL,
	"finance_entry_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"undone_at" timestamp with time zone,
	"undone_by" uuid,
	CONSTRAINT "item_sales_quantity_chk" CHECK ("item_sales"."quantity" between 1 and 100000),
	CONSTRAINT "item_sales_money_chk" CHECK ("item_sales"."unit_price_minor" >= 0 and "item_sales"."total_minor" >= 0)
);
--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "image_png" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "offering" text DEFAULT 'both' NOT NULL;--> statement-breakpoint
ALTER TABLE "item_sales" ADD CONSTRAINT "item_sales_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_sales" ADD CONSTRAINT "item_sales_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_sales" ADD CONSTRAINT "item_sales_finance_entry_id_finance_entries_id_fk" FOREIGN KEY ("finance_entry_id") REFERENCES "public"."finance_entries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "item_sales_org_item_idx" ON "item_sales" USING btree ("org_id","item_id");--> statement-breakpoint
CREATE INDEX "item_sales_org_day_idx" ON "item_sales" USING btree ("org_id","sold_on");--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_image_size_chk" CHECK (length("items"."image_png") <= 170000);--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_offering_chk" CHECK ("organizations"."offering" in ('services','products','both'));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON item_sales TO obd_app;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON item_sales FROM anon, authenticated;
  END IF;
END
$$;--> statement-breakpoint
ALTER TABLE item_sales ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE item_sales FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY item_sales_tenant ON item_sales TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());
