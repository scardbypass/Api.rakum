-- Safe to run again. Keeps existing plans, accounts and transactions intact.
CREATE TABLE IF NOT EXISTS license_orders (
  id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  plan_id INT NOT NULL,
  days INT NOT NULL,
  amount INT NOT NULL,
  status ENUM('pending','paid','failed','expired','cancelled','refunded') NOT NULL DEFAULT 'pending',
  provider_id VARCHAR(80) UNIQUE,
  payment_url TEXT,
  qris_image_url TEXT,
  qris_payload TEXT,
  total_amount INT,
  provider_status VARCHAR(32),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  checked_at DATETIME NULL,
  paid_at DATETIME NULL,
  INDEX license_orders_user (user_id,created_at),
  INDEX license_orders_pending (status,checked_at),
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (plan_id) REFERENCES plans(id)
);
