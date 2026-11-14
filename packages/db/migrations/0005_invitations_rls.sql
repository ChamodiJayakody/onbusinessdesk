-- Invitations follow the same tenant rules as every other business table (see 0001_rls.sql).
-- No DELETE: invitations are revoked (status change), never deleted, so the history stays.
GRANT SELECT, INSERT, UPDATE ON invitations TO obd_app;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON invitations FROM anon, authenticated;
  END IF;
END
$$;
--> statement-breakpoint
ALTER TABLE invitations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE invitations FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY invitations_tenant ON invitations TO obd_app
  USING (org_id = app_org_id())
  WITH CHECK (org_id = app_org_id());
