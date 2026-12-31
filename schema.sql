CREATE DATABASE IF NOT EXISTS travelslot CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE travelslot;
CREATE TABLE users(id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, name VARCHAR(150) NOT NULL, owner VARCHAR(150), email VARCHAR(254) NOT NULL UNIQUE, phone VARCHAR(32), password_hash VARCHAR(255) NOT NULL, role ENUM('admin','user') DEFAULT 'user', suspended BOOLEAN DEFAULT FALSE, expires_at DATETIME NULL, api_hash CHAR(64) UNIQUE, api_enabled BOOLEAN DEFAULT TRUE, session_version INT DEFAULT 0, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE categories(id INT AUTO_INCREMENT PRIMARY KEY,name VARCHAR(150) NOT NULL UNIQUE, config JSON, active BOOLEAN DEFAULT TRUE);
CREATE TABLE areas(id INT AUTO_INCREMENT PRIMARY KEY,category_id INT NOT NULL,name VARCHAR(150) NOT NULL,active BOOLEAN DEFAULT TRUE,FOREIGN KEY(category_id) REFERENCES categories(id));
CREATE TABLE destinations(id INT AUTO_INCREMENT PRIMARY KEY,area_id INT NOT NULL,name VARCHAR(150) NOT NULL,alias VARCHAR(255),slug VARCHAR(255),api_mode ENUM('inherit','custom') DEFAULT 'inherit',config JSON,active BOOLEAN DEFAULT TRUE,sort_order INT NOT NULL DEFAULT 2147483647,source_status ENUM('unknown','available','unavailable','inactive') NOT NULL DEFAULT 'unknown',FOREIGN KEY(area_id) REFERENCES areas(id));
CREATE TABLE counters(id INT AUTO_INCREMENT PRIMARY KEY,destination_id INT NOT NULL,name VARCHAR(150) NOT NULL,uid VARCHAR(255) NOT NULL,duration INT NOT NULL DEFAULT 2,min_booking INT NOT NULL DEFAULT 1,low_quota_threshold INT NOT NULL DEFAULT 20,quota_enabled BOOLEAN NOT NULL DEFAULT TRUE,active BOOLEAN DEFAULT TRUE,FOREIGN KEY(destination_id) REFERENCES destinations(id));
CREATE TABLE plans(id INT AUTO_INCREMENT PRIMARY KEY,days INT NOT NULL,price INT NOT NULL,active BOOLEAN DEFAULT TRUE);
CREATE TABLE transactions(id BIGINT AUTO_INCREMENT PRIMARY KEY,user_id BIGINT UNSIGNED NOT NULL,days INT NOT NULL,amount INT NOT NULL,status ENUM('pending','paid','failed') DEFAULT 'pending',provider_ref VARCHAR(150) UNIQUE,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(user_id) REFERENCES users(id));
CREATE TABLE audit_logs(id BIGINT AUTO_INCREMENT PRIMARY KEY,actor_id BIGINT UNSIGNED,action VARCHAR(100),target VARCHAR(150),created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
INSERT INTO categories(name,config) VALUES ('Taman Nasional','{"adapter":"ayo","base":"https://api.ayoketamannasional.kehutanan.go.id","ttl":120}');
INSERT INTO areas(category_id,name) VALUES (1,'TN Bromo Tengger Semeru');
INSERT INTO destinations(area_id,name,alias,slug) VALUES (1,'Ranu Kumbolo','rakum semeru','gunung-semeru-tn-bromo-tengger-semeru');
INSERT INTO counters(destination_id,name,uid,duration,min_booking) VALUES (1,'Ranupani','019f26da-0a65-7112-b664-bf42126450c0',2,2);
INSERT INTO plans(days,price) VALUES (30,100000),(90,270000),(180,500000),(365,900000);
-- Safe to run again. Keeps existing plans, accounts and transactions intact.
CREATE TABLE IF NOT EXISTS license_orders (
  id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  plan_id INT NOT NULL,
  days INT NOT NULL,
  amount INT NOT NULL,
  unique_code SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  status ENUM('pending','paid','failed','expired','cancelled','refunded') NOT NULL DEFAULT 'pending',
  provider_id VARCHAR(80) UNIQUE,
  checkout_provider ENUM('gopay','mandiri','shopeepay') NULL,
  checkout_method VARCHAR(32) NULL,
  payment_instructions JSON NULL,
  payment_url TEXT,
  qris_image_url TEXT,
  qris_payload TEXT,
  total_amount INT,
  provider_status VARCHAR(32),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME(3) NULL,
  checked_at DATETIME NULL,
  paid_at DATETIME NULL,
  archived_at DATETIME(3) NULL,
  INDEX license_orders_user (user_id,created_at),
  INDEX license_orders_pending (status,checked_at),
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (plan_id) REFERENCES plans(id)
);
-- Idempotent migration for existing Vista databases.
CREATE TABLE IF NOT EXISTS app_settings (
  name VARCHAR(80) PRIMARY KEY,
  enabled BOOLEAN NOT NULL DEFAULT FALSE
);
INSERT IGNORE INTO app_settings(name,enabled) VALUES ('trial_enabled',FALSE);
ALTER TABLE users ADD COLUMN IF NOT EXISTS trial_granted_at DATETIME NULL;
-- No row is inserted: existing BayarGo environment settings remain effective until admin saves.
CREATE TABLE IF NOT EXISTS payment_settings (
  id TINYINT PRIMARY KEY,
  mode ENUM('off','bayargo','manual') NOT NULL DEFAULT 'off',
  secret_encrypted TEXT NULL,
  manual_phone VARCHAR(20) NULL,
  qris_provider ENUM('gopay','mandiri','shopeepay') NULL,
  enabled_methods JSON NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tiket_sync_settings (
 id TINYINT PRIMARY KEY,
 enabled BOOLEAN NOT NULL DEFAULT FALSE,
 interval_hours INT NOT NULL DEFAULT 6,
 status ENUM('idle','running','success','error') NOT NULL DEFAULT 'idle',
 last_started DATETIME NULL,
 last_finished DATETIME NULL,
 last_success DATETIME NULL,
 last_result JSON NULL,
 last_error VARCHAR(255) NULL
);
INSERT IGNORE INTO tiket_sync_settings(id) VALUES (1);

CREATE TABLE IF NOT EXISTS bot_settings (
 id TINYINT UNSIGNED PRIMARY KEY, enabled BOOLEAN NOT NULL DEFAULT FALSE,
 phone VARCHAR(20) NULL
);
INSERT IGNORE INTO bot_settings(id,enabled) VALUES (1,0);
CREATE TABLE IF NOT EXISTS bot_links (
 user_id BIGINT UNSIGNED PRIMARY KEY,
 jid VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
 linked_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
