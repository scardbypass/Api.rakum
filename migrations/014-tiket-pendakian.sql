-- Optional starter catalog. Run after obtaining provider permission.
-- Existing categories, destinations, counters and user data are not changed.
START TRANSACTION;
INSERT INTO categories(name,config,active)
SELECT 'Tiket Pendakian',JSON_OBJECT('adapter','tiket','base','https://api.tiketpendakian.com','ttl',300),1
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name='Tiket Pendakian');
SET @tp_cat=(SELECT id FROM categories WHERE name='Tiket Pendakian' AND JSON_UNQUOTE(JSON_EXTRACT(config,'$.adapter'))='tiket' LIMIT 1);
INSERT INTO areas(category_id,name,active)
SELECT @tp_cat,'Tiket Pendakian',1 WHERE @tp_cat IS NOT NULL AND NOT EXISTS (SELECT 1 FROM areas WHERE category_id=@tp_cat);
SET @tp_area=(SELECT id FROM areas WHERE category_id=@tp_cat ORDER BY id LIMIT 1);
INSERT INTO destinations(area_id,name,alias,slug,api_mode,active)
SELECT @tp_area,'Gunung Buthak','butak panderman toyomerto','98bcdd91-384d-4504-b098-a2117faca149','inherit',1
WHERE @tp_area IS NOT NULL AND NOT EXISTS (SELECT 1 FROM destinations WHERE area_id=@tp_area AND slug='98bcdd91-384d-4504-b098-a2117faca149');
SET @tp_dest=(SELECT id FROM destinations WHERE area_id=@tp_area AND slug='98bcdd91-384d-4504-b098-a2117faca149' ORDER BY id LIMIT 1);
INSERT INTO counters(destination_id,name,uid,duration,min_booking,low_quota_threshold,active)
SELECT @tp_dest,'Toyomerto (Panderman)','98c30791-509a-4fba-bff9-ba8a737c1b4f',1,1,20,1
WHERE @tp_dest IS NOT NULL AND NOT EXISTS (SELECT 1 FROM counters WHERE destination_id=@tp_dest AND uid='98c30791-509a-4fba-bff9-ba8a737c1b4f');
COMMIT;
