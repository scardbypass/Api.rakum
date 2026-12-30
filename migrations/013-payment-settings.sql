-- No row is inserted: existing BayarGo environment settings remain effective until admin saves.
CREATE TABLE IF NOT EXISTS payment_settings (
  id TINYINT PRIMARY KEY,
  mode ENUM('off','bayargo','manual') NOT NULL DEFAULT 'off',
  secret_encrypted TEXT NULL,
  manual_phone VARCHAR(20) NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
