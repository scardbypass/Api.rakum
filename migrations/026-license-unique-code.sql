-- Existing invoices retain the exact amount originally sent to BayarGo.
ALTER TABLE license_orders ADD COLUMN IF NOT EXISTS unique_code SMALLINT UNSIGNED NOT NULL DEFAULT 0;
