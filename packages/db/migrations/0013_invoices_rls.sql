-- Same tenant rules as every other business table (see 0001_rls.sql).
-- Drafts may be deleted; the triggers below refuse to delete or change an issued invoice.
GRANT SELECT, INSERT, UPDATE, DELETE ON invoices, invoice_lines TO obd_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON invoice_counters TO obd_app;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON invoices, invoice_lines, invoice_counters FROM anon, authenticated;
  END IF;
END
$$;
--> statement-breakpoint
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE invoices FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE invoice_lines ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE invoice_lines FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE invoice_counters ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE invoice_counters FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY invoices_tenant ON invoices TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());
--> statement-breakpoint
CREATE POLICY invoice_lines_tenant ON invoice_lines TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());
--> statement-breakpoint
CREATE POLICY invoice_counters_tenant ON invoice_counters TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());
--> statement-breakpoint
-- An issued invoice is a legal document: its number, client, dates and amounts never change.
-- After issue only the status, the amount paid and the void details may change, and a void
-- invoice is final. Only drafts can be deleted.
CREATE FUNCTION invoices_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'Only draft invoices can be deleted' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.status = 'void' THEN
    RAISE EXCEPTION 'A void invoice cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status <> 'draft' AND (
    NEW.org_id, NEW.number, NEW.contact_id, NEW.project_id, NEW.issue_date, NEW.due_date,
    NEW.currency, NEW.notes, NEW.subtotal_minor, NEW.tax_minor, NEW.total_minor,
    NEW.created_by, NEW.issued_at, NEW.issued_by, NEW.created_at
  ) IS DISTINCT FROM (
    OLD.org_id, OLD.number, OLD.contact_id, OLD.project_id, OLD.issue_date, OLD.due_date,
    OLD.currency, OLD.notes, OLD.subtotal_minor, OLD.tax_minor, OLD.total_minor,
    OLD.created_by, OLD.issued_at, OLD.issued_by, OLD.created_at
  ) THEN
    RAISE EXCEPTION 'An issued invoice cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status = 'draft' AND OLD.status <> 'draft' THEN
    RAISE EXCEPTION 'An issued invoice cannot go back to draft' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER invoices_guard BEFORE UPDATE OR DELETE ON invoices
  FOR EACH ROW EXECUTE FUNCTION invoices_guard();
--> statement-breakpoint
-- Lines can only be added, changed or removed while their invoice is a draft.
-- (When a draft is deleted its lines go with it; the invoice row is already gone by then.)
CREATE FUNCTION invoice_lines_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  invoice_status text;
BEGIN
  SELECT status INTO invoice_status FROM invoices
  WHERE id = COALESCE(NEW.invoice_id, OLD.invoice_id);
  IF invoice_status IS NOT NULL AND invoice_status <> 'draft' THEN
    RAISE EXCEPTION 'Lines of an issued invoice cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER invoice_lines_guard BEFORE INSERT OR UPDATE OR DELETE ON invoice_lines
  FOR EACH ROW EXECUTE FUNCTION invoice_lines_guard();
