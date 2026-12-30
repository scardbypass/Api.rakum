-- Store the BayarGo-provided UTC payment deadline. Do not invent deadlines for old orders.
ALTER TABLE license_orders ADD COLUMN IF NOT EXISTS expires_at DATETIME(3) NULL AFTER created_at;
