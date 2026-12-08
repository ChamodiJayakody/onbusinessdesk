-- Removing a whole DEMO business (scripts/demo-cleanup.ts). The guards that protect issued
-- invoices, sent quotes and billed time also stop the business itself from being deleted. They
-- now let rows go when the admin cleanup says, for this transaction only, which business it is
-- deleting. The app's own role (obd_app) can never use this.
CREATE OR REPLACE FUNCTION obd_deleting_org(org uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT current_user <> 'obd_app'
     AND current_setting('obd.deleting_org', true) = org::text
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.invoice_lines_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $$
DECLARE
  invoice_status text;
BEGIN
  IF TG_OP = 'DELETE' AND obd_deleting_org(OLD.org_id) THEN
    RETURN OLD;
  END IF;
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
CREATE OR REPLACE FUNCTION public.quote_lines_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $$
DECLARE
  quote_status text;
BEGIN
  IF TG_OP = 'DELETE' AND obd_deleting_org(OLD.org_id) THEN
    RETURN OLD;
  END IF;
  SELECT status INTO quote_status FROM quotes WHERE id = COALESCE(NEW.quote_id, OLD.quote_id);
  IF quote_status IS NOT NULL AND quote_status <> 'draft' THEN
    RAISE EXCEPTION 'Lines of a sent quote cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.invoices_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' AND obd_deleting_org(OLD.org_id) THEN
    RETURN OLD;
  END IF;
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
    NEW.created_by, NEW.issued_at, NEW.issued_by, NEW.created_at,
    NEW.supply_date, NEW.template, NEW.template_snapshot, NEW.tax_invoice, NEW.seller_name, NEW.seller_tin, NEW.seller_address,
    NEW.seller_phone, NEW.buyer_name, NEW.buyer_tin, NEW.buyer_address
  ) IS DISTINCT FROM (
    OLD.org_id, OLD.number, OLD.contact_id, OLD.project_id, OLD.issue_date, OLD.due_date,
    OLD.currency, OLD.notes, OLD.subtotal_minor, OLD.tax_minor, OLD.total_minor,
    OLD.created_by, OLD.issued_at, OLD.issued_by, OLD.created_at,
    OLD.supply_date, OLD.template, OLD.template_snapshot, OLD.tax_invoice, OLD.seller_name, OLD.seller_tin, OLD.seller_address,
    OLD.seller_phone, OLD.buyer_name, OLD.buyer_tin, OLD.buyer_address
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
CREATE OR REPLACE FUNCTION public.quotes_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' AND obd_deleting_org(OLD.org_id) THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'Only draft quotes can be deleted' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.status <> 'draft' AND (
    NEW.org_id, NEW.number, NEW.contact_id, NEW.project_id, NEW.issue_date, NEW.valid_until,
    NEW.currency, NEW.notes, NEW.subtotal_minor, NEW.tax_minor, NEW.total_minor,
    NEW.created_by, NEW.sent_at, NEW.sent_by, NEW.created_at
  ) IS DISTINCT FROM (
    OLD.org_id, OLD.number, OLD.contact_id, OLD.project_id, OLD.issue_date, OLD.valid_until,
    OLD.currency, OLD.notes, OLD.subtotal_minor, OLD.tax_minor, OLD.total_minor,
    OLD.created_by, OLD.sent_at, OLD.sent_by, OLD.created_at
  ) THEN
    RAISE EXCEPTION 'A sent quote cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status = 'draft' AND OLD.status <> 'draft' THEN
    RAISE EXCEPTION 'A sent quote cannot go back to draft' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.time_entries_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' AND obd_deleting_org(OLD.org_id) THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'DELETE' THEN
    IF OLD.invoice_id IS NOT NULL THEN
      RAISE EXCEPTION 'billed time can''t be deleted' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.invoice_id IS NOT NULL AND (
    NEW.user_id, NEW.project_id, NEW.entry_date, NEW.started_at, NEW.ended_at, NEW.minutes,
    NEW.note, NEW.billable
  ) IS DISTINCT FROM (
    OLD.user_id, OLD.project_id, OLD.entry_date, OLD.started_at, OLD.ended_at, OLD.minutes,
    OLD.note, OLD.billable
  ) THEN
    RAISE EXCEPTION 'billed time can''t be changed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
