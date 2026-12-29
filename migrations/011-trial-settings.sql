-- Idempotent migration for existing Vista databases.
CREATE TABLE IF NOT EXISTS app_settings (
  name VARCHAR(80) PRIMARY KEY,
  enabled BOOLEAN NOT NULL DEFAULT FALSE
);
INSERT IGNORE INTO app_settings(name,enabled) VALUES ('trial_enabled',FALSE);
ALTER TABLE users ADD COLUMN IF NOT EXISTS trial_granted_at DATETIME NULL;
