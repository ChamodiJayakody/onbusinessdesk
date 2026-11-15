-- Same tenant rules as every other business table (see 0001_rls.sql).
GRANT SELECT, INSERT, UPDATE, DELETE ON contacts, projects TO obd_app;
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON project_members TO obd_app;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON contacts, projects, project_members FROM anon, authenticated;
  END IF;
END
$$;
--> statement-breakpoint
ALTER TABLE contacts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE contacts FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE projects FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE project_members ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE project_members FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY contacts_tenant ON contacts TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());
--> statement-breakpoint
CREATE POLICY projects_tenant ON projects TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());
--> statement-breakpoint
CREATE POLICY project_members_tenant ON project_members TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());
