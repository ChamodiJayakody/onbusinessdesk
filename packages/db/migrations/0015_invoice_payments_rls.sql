-- Same tenant rules as every other business table (see 0001_rls.sql).
-- Payments have no DELETE grant, and the trigger below allows only one change: reversing.
GRANT SELECT, INSERT, UPDATE ON invoice_payments TO obd_app;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON invoice_payments FROM anon, authenticated;
  END IF;
END
$$;
--> statement-breakpoint
ALTER TABLE invoice_payments ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE invoice_payments FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY invoice_payments_tenant ON invoice_payments TO obd_app
  USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());
--> statement-breakpoint
-- A payment's amount, date and invoice never change. The only allowed update is reversing it
-- once (setting reversed_at, reversed_by and reverse_reason).
CREATE FUNCTION invoice_payments_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.reversed_at IS NOT NULL THEN
    RAISE EXCEPTION 'A reversed payment cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  IF (
    NEW.org_id, NEW.invoice_id, NEW.payment_date, NEW.amount_minor, NEW.currency, NEW.method,
    NEW.reference, NEW.recorded_by, NEW.created_at
  ) IS DISTINCT FROM (
    OLD.org_id, OLD.invoice_id, OLD.payment_date, OLD.amount_minor, OLD.currency, OLD.method,
    OLD.reference, OLD.recorded_by, OLD.created_at
  ) THEN
    RAISE EXCEPTION 'A payment cannot be edited; reverse it instead' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER invoice_payments_guard BEFORE UPDATE ON invoice_payments
  FOR EACH ROW EXECUTE FUNCTION invoice_payments_guard();
--> statement-breakpoint
-- Payments only go on invoices that are issued (or partly paid), in the invoice's currency.
CREATE FUNCTION invoice_payments_check_invoice() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  inv record;
BEGIN
  SELECT status, currency INTO inv FROM invoices WHERE id = NEW.invoice_id;
  IF inv.status IS NULL OR inv.status NOT IN ('issued', 'partly_paid') THEN
    RAISE EXCEPTION 'Payments can only be recorded on an unpaid issued invoice' USING ERRCODE = 'check_violation';
  END IF;
  IF inv.currency <> NEW.currency THEN
    RAISE EXCEPTION 'A payment must be in the invoice currency' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER invoice_payments_check_invoice BEFORE INSERT ON invoice_payments
  FOR EACH ROW EXECUTE FUNCTION invoice_payments_check_invoice();
