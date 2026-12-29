USE travelslot;
ALTER TABLE counters ADD COLUMN IF NOT EXISTS min_booking INT NOT NULL DEFAULT 1, ADD COLUMN IF NOT EXISTS low_quota_threshold INT NOT NULL DEFAULT 20;
UPDATE counters c JOIN destinations d ON d.id=c.destination_id SET c.min_booking=2 WHERE d.slug='gunung-semeru-tn-bromo-tengger-semeru' AND c.uid='019f26da-0a65-7112-b664-bf42126450c0';
