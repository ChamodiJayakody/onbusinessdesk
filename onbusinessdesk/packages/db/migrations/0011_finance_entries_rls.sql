-- Same tenant rules as every other business table (see 0001_rls.sql).
-- Money records have no DELETE grant: they are hidden with deleted_at, never removed.
GRANT SELECT, INSERT, UPDATE ON finance_categories, finance_entries TO obd_app;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON finance_categories, finance_entries FROM anon, authenticated;
  END IF;
END
$$;
--> statement-breakpoint
ALTER TABLE finance_categories ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE finance_categories FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE finance_entries ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE finance_entries FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY finance_categories_tenant ON finance_categories TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());
--> statement-breakpoint
CREATE POLICY finance_entries_tenant ON finance_entries TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());
--> statement-breakpoint
-- Default categories for businesses that already exist. New businesses get them when created.
INSERT INTO finance_categories (org_id, kind, name)
SELECT o.id, d.kind, d.name
FROM organizations o
CROSS JOIN (VALUES
  ('expense', 'Rent'), ('expense', 'Salaries & wages'), ('expense', 'Utilities'),
  ('expense', 'Software & subscriptions'), ('expense', 'Travel & transport'), ('expense', 'Marketing'),
  ('expense', 'Office supplies'), ('expense', 'Professional fees'), ('expense', 'Bank charges'),
  ('expense', 'Other expenses'),
  ('income', 'Sales'), ('income', 'Services'), ('income', 'Other income')
) AS d(kind, name)
ON CONFLICT DO NOTHING;
