-- Default max value appends new/unsorted destinations; id breaks ties.
-- Existing display order stays unchanged until an admin moves an item.
ALTER TABLE destinations ADD COLUMN IF NOT EXISTS sort_order INT NOT NULL DEFAULT 2147483647;
-- A route may be listed by its source without exposing a quota calendar.
ALTER TABLE counters ADD COLUMN IF NOT EXISTS quota_enabled BOOLEAN NOT NULL DEFAULT TRUE;
