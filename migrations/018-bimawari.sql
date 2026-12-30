-- Optional: only after permission for third-party access has been obtained.
-- Slug and UID are local identifiers, not upstream identifiers.
START TRANSACTION;
INSERT INTO categories(name,config,active)
SELECT 'Bimawari',JSON_OBJECT('adapter','bimawari','base','https://visit.bimawari.com','ttl',300),1
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name='Bimawari');
SET @bm_cat=(SELECT id FROM categories WHERE name='Bimawari' AND JSON_UNQUOTE(JSON_EXTRACT(config,'$.adapter'))='bimawari' ORDER BY id LIMIT 1);
INSERT INTO areas(category_id,name,active)
SELECT @bm_cat,'Bimawari',1 WHERE @bm_cat IS NOT NULL AND NOT EXISTS (SELECT 1 FROM areas WHERE category_id=@bm_cat);
SET @bm_area=(SELECT id FROM areas WHERE category_id=@bm_cat ORDER BY id LIMIT 1);
INSERT INTO destinations(area_id,name,alias,slug,api_mode,active)
SELECT @bm_area,'Gunung Sumbing (Dukuh Seman)','bimawari sumbing dukuh seman','sumbing-dukuh-seman','inherit',1
WHERE @bm_area IS NOT NULL AND NOT EXISTS (SELECT 1 FROM destinations WHERE area_id=@bm_area AND slug='sumbing-dukuh-seman');
SET @bm_dest=(SELECT id FROM destinations WHERE area_id=@bm_area AND slug='sumbing-dukuh-seman' AND api_mode='inherit' ORDER BY id LIMIT 1);
INSERT INTO counters(destination_id,name,uid,duration,min_booking,low_quota_threshold,active)
SELECT @bm_dest,'Dukuh Seman','bimawari-dukuh-seman',1,1,20,1
WHERE @bm_dest IS NOT NULL AND NOT EXISTS (SELECT 1 FROM counters WHERE destination_id=@bm_dest AND uid='bimawari-dukuh-seman');
COMMIT;
