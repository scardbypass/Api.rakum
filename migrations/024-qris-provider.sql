-- Store the merchant's explicitly selected QRIS provider and freeze it per checkout.
-- NULL preserves the environment fallback and leaves historical payments untouched.
ALTER TABLE payment_settings ADD COLUMN IF NOT EXISTS qris_provider ENUM('gopay','mandiri','shopeepay') NULL;
ALTER TABLE license_orders ADD COLUMN IF NOT EXISTS checkout_provider ENUM('gopay','mandiri','shopeepay') NULL;
