CREATE TABLE "stock_moves" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"quantity" integer NOT NULL,
	"moved_on" date NOT NULL,
	"note" text,
	"supplier_id" uuid,
	"cost_minor" bigint,
	"finance_entry_id" uuid,
	"sale_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_moves_kind_chk" CHECK ("stock_moves"."kind" in ('in','sale','undo','adjust')),
	CONSTRAINT "stock_moves_quantity_chk" CHECK ("stock_moves"."quantity" <> 0 and abs("stock_moves"."quantity") <= 1000000),
	CONSTRAINT "stock_moves_cost_chk" CHECK ("stock_moves"."cost_minor" >= 0)
);
--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "track_stock" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "low_stock_at" integer;--> statement-breakpoint
ALTER TABLE "stock_moves" ADD CONSTRAINT "stock_moves_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_moves" ADD CONSTRAINT "stock_moves_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_moves" ADD CONSTRAINT "stock_moves_supplier_id_contacts_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_moves" ADD CONSTRAINT "stock_moves_finance_entry_id_finance_entries_id_fk" FOREIGN KEY ("finance_entry_id") REFERENCES "public"."finance_entries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_moves" ADD CONSTRAINT "stock_moves_sale_id_item_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."item_sales"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stock_moves_org_item_idx" ON "stock_moves" USING btree ("org_id","item_id");--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_low_stock_chk" CHECK ("items"."low_stock_at" between 0 and 1000000);--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON stock_moves TO obd_app;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON stock_moves FROM anon, authenticated;
  END IF;
END
$$;--> statement-breakpoint
ALTER TABLE stock_moves ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE stock_moves FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY stock_moves_tenant ON stock_moves TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());--> statement-breakpoint
-- every business gets the new Logistics department, on unless it only sells services
INSERT INTO "departments" ("org_id", "key", "name", "active")
SELECT o."id", 'logistics', 'Logistics', o."offering" <> 'services' FROM "organizations" o
ON CONFLICT ("org_id", "key") DO NOTHING;
