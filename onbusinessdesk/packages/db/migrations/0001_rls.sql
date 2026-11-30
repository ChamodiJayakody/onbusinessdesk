-- Row Level Security: tenant isolation enforced by Postgres itself (Blueprint §4.2, ADR-001).
-- The app connects as obd_app. Every request sets app.org_id / app.user_id inside its transaction.

-- 1. The restricted app role (password is set separately, never in a migration)
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'obd_app') THEN
    CREATE ROLE obd_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;
--> statement-breakpoint

-- 2. Helpers that read the tenant context ('' or unset -> NULL, which matches nothing)
CREATE OR REPLACE FUNCTION app_org_id() RETURNS uuid
  LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.org_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_user_id() RETURNS uuid
  LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;
--> statement-breakpoint

-- 3. Grants: only what the app needs. audit_events is append-only (no UPDATE / DELETE).
GRANT USAGE ON SCHEMA public TO obd_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON organizations, users, memberships TO obd_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON audit_events TO obd_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_org_id(), app_user_id() TO obd_app;
--> statement-breakpoint

-- 4. Supabase only: keep these tables away from the public Data API roles
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON organizations, users, memberships, audit_events FROM anon, authenticated;
  END IF;
END
$$;
--> statement-breakpoint

-- 5. Turn RLS on. FORCE makes it apply even to the table owner.
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE organizations FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE users FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE memberships FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE audit_events FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

-- 6. Policies (only for obd_app; every other role sees nothing)
-- Memberships: rows of the current org, plus the user's own memberships (for the org switcher).
CREATE POLICY memberships_tenant ON memberships TO obd_app
  USING (org_id = app_org_id() OR user_id = app_user_id())
  WITH CHECK (org_id = app_org_id());
--> statement-breakpoint
-- Organizations: the current org, plus orgs the user belongs to (names for the switcher).
CREATE POLICY organizations_tenant ON organizations TO obd_app
  USING (
    id = app_org_id()
    OR EXISTS (SELECT 1 FROM memberships m WHERE m.org_id = organizations.id AND m.user_id = app_user_id())
  )
  WITH CHECK (id = app_org_id());
--> statement-breakpoint
-- Users: yourself, plus members of the current org.
CREATE POLICY users_tenant ON users TO obd_app
  USING (
    id = app_user_id()
    OR EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = users.id AND m.org_id = app_org_id())
  )
  WITH CHECK (id = app_user_id());
--> statement-breakpoint
-- Audit events: only the current org.
CREATE POLICY audit_events_tenant ON audit_events TO obd_app
  USING (org_id = app_org_id())
  WITH CHECK (org_id = app_org_id());
