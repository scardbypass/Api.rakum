-- Idempotent; retains all invoices, payment references and audit history.
ALTER TABLE license_orders ADD COLUMN IF NOT EXISTS archived_at DATETIME(3) NULL;
