-- Preserve legacy QRIS settings and historical invoices; NULL means legacy fallback.
ALTER TABLE payment_settings ADD COLUMN IF NOT EXISTS enabled_methods JSON NULL;
ALTER TABLE license_orders ADD COLUMN IF NOT EXISTS checkout_method VARCHAR(32) NULL;
ALTER TABLE license_orders ADD COLUMN IF NOT EXISTS payment_instructions JSON NULL;
