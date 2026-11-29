-- Same tenant rules as every other business table (see 0001_rls.sql).
-- No UPDATE: a file is added or removed, never changed.
GRANT SELECT, INSERT, DELETE ON files TO obd_app;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON files FROM anon, authenticated;
  END IF;
END
$$;
--> statement-breakpoint
ALTER TABLE files ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE files FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY files_tenant ON files TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());
