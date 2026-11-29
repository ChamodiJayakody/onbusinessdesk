-- Same tenant rules as every other business table (see 0001_rls.sql).
GRANT SELECT, INSERT, UPDATE, DELETE ON tasks TO obd_app;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON tasks FROM anon, authenticated;
  END IF;
END
$$;
--> statement-breakpoint
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tasks FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tasks_tenant ON tasks TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());
