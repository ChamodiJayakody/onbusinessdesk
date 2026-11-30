-- Same tenant rules as every other business table (see 0001_rls.sql).
GRANT SELECT, INSERT, DELETE ON member_permission_grants TO obd_app;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON member_permission_grants FROM anon, authenticated;
  END IF;
END
$$;
--> statement-breakpoint
ALTER TABLE member_permission_grants ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE member_permission_grants FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY member_permission_grants_tenant ON member_permission_grants TO obd_app
  USING (org_id = app_org_id())
  WITH CHECK (org_id = app_org_id());
