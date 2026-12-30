-- User-supplied catalog: 47 UUIDs; do not overwrite existing rows.
-- Run in one MariaDB session, after schema and prior migrations.
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TEMPORARY TABLE vista_ayo_import (
  name VARCHAR(150), slug VARCHAR(255), via VARCHAR(150),
  uid CHAR(36) PRIMARY KEY, duration INT, min_booking INT, quota_enabled BOOLEAN
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT INTO vista_ayo_import VALUES
('Ranu Kumbolo','gunung-semeru-tn-bromo-tengger-semeru','Ranupani','019f26da-0a65-7112-b664-bf42126450c0',2,2,1),
('Kawah Ijen','ayo-import-kawah-ijen','Paltuding','019d6b4f-2433-706e-b8be-f49b39fa910a',1,1,1),
('Gunung Kerinci','ayo-import-gunung-kerinci','Kersik Tuo','019c4fa3-f8a2-7016-8350-26012c9090dd',2,1,1),
('Gunung Kerinci','ayo-import-gunung-kerinci','Solsel','019c4fa5-d78d-7005-9a91-8868cd3f6ac2',2,1,1),
('Danau Gunung Tujuh','ayo-import-danau-gunung-tujuh','Gunung Tujuh','019c4fa7-4ec6-72c7-b3f3-7b91fe38c8b9',1,1,1),
('Gandang Dewata','ayo-import-gandang-dewata','Rantepongko','01a230b7-8ff1-7369-a40e-69411da9d015',1,1,1),
('Danau Tanralili – Lembah Lohe','ayo-import-danau-tanralili-lembah-lohe','Lengkese','01a0f6b7-22eb-7653-a2c6-01365b022b53',1,1,1),
('Bulu'' Baria','ayo-import-bulu-baria','Pattiro','01a0f6a2-2ba8-71ba-b3cc-7381e5d6ed71',1,1,1),
('Gunung Mambulilling','ayo-import-gunung-mambulilling','Mambulilling','01a234db-1ea9-706d-96c2-2de103c949ed',1,1,1),
('Gunung Salak 1','ayo-import-gunung-salak-1','Cidahu','019c74d4-14c7-706a-907a-b5f7ad1194cb',1,1,1),
('Gunung Salak 1','ayo-import-gunung-salak-1','Cimalati','019c9e61-ab93-73fc-a635-abc070c745cc',1,1,1),
('Gunung Salak 1','ayo-import-gunung-salak-1','Pasir Rengit','019cbcb6-3bc5-746c-a147-b996caf842e9',1,1,1),
('Gunung Salak 2','ayo-import-gunung-salak-2','Ajisaka','019cbbd4-7c99-7762-828d-d823e92f7be7',1,1,1),
('Cidahu','ayo-import-cidahu','Wisata Cidahu','019c4faf-454c-7499-ae3f-1b8b0dd0796a',1,1,1),
('Cikadupunah','ayo-import-cikadupunah','Cikadupunah','019f39a8-6fe2-7509-8698-4a74c96fa122',1,1,1),
('Gunung Bunder','ayo-import-gunung-bunder','Wisata Gunung Bunder','019cbc59-7fd5-74f8-9988-c57e2cf9aebc',1,1,1),
('Gunung Luhur','ayo-import-gunung-luhur','Gunung Luhur','019c4fb0-3132-75de-89c9-d27b89351606',1,1,1),
('Sukamantri','ayo-import-sukamantri','Camping Ground Sabuk Gunung','019f3990-bcf9-72f2-893a-e9f6e7c1c5da',1,1,1),
('Curug Nangka','ayo-import-curug-nangka','Curug Nangka','019c4fb1-3a5e-7395-ba2b-18389d034606',1,1,1),
('Tanjung Puting','ayo-import-tanjung-puting','Camp Leakey','01a1a0e8-26ed-76ca-9372-b3eeae6c1ccc',1,1,1),
('Tanjung Puting','ayo-import-tanjung-puting','Pondok Tanggui','01a20b89-13f9-7709-bc8e-d905632f638c',1,1,1),
('Tanjung Puting','ayo-import-tanjung-puting','Tanjung Harapan','01a20b8b-3acc-711b-a863-933da486176c',1,1,1),
('Argopuro','ayo-import-argopuro','Baderan','019e5eef-e9e5-75f0-a392-2a2766da19fb',1,1,0),
('Argopuro','ayo-import-argopuro','Bremi','019e5ef2-ed17-73ea-9489-0c51c17f8c52',1,1,0),
('Sembalun','ayo-import-sembalun','Sembalun','01a20dab-9444-74ee-ba2f-da895469cbc1',1,1,0),
('Gunung Tambora','ayo-import-gunung-tambora','Doro Ncanga','019f6017-3bfa-7085-8291-136323192c61',1,1,0),
('Gunung Tambora','ayo-import-gunung-tambora','Kawinda Toi','019f601b-1c96-7716-868d-981325b0813a',1,1,0),
('Gunung Tambora','ayo-import-gunung-tambora','Pancasila','019f601d-78f9-742b-836a-7cbef94dbd14',1,1,0),
('Gunung Tambora','ayo-import-gunung-tambora','Piong','019f6012-8497-722d-ab3a-454055e28d4a',1,1,0),
('Gunung Masurai','ayo-import-gunung-masurai','Masurai','019c7002-60a6-76bb-be9c-2e40d1b4f2b6',1,1,0),
('Bukit Raya','ayo-import-bukit-raya','Kalimantan Barat – Nanga Pinoh','019e90c9-5625-712f-aaff-68ab7c7793ce',1,1,0),
('Bukit Raya','ayo-import-bukit-raya','Kalimantan Tengah – Kasongan','019e90d4-ca7a-719d-9ec4-e8a9f2b6f909',1,1,0),
('Bukit Kaba','ayo-import-bukit-kaba','Sempiang','019e4467-2232-73cb-b440-6f0d8f4bdaca',1,1,0),
('Bukit Kaba','ayo-import-bukit-kaba','Sumber Urip','019e4462-d984-7583-ba72-b93c6d1a69a1',1,1,0),
('Bulusaraung','ayo-import-bulusaraung','Pendakian','01a0e5af-949a-72ba-a0b0-0baaf67ffed6',1,1,0),
('Bulusaraung','ayo-import-bulusaraung','Pelajar/Mahasiswa','01a19fa1-d66c-72bd-8196-5739fe70f9bd',1,1,0),
('Gunung Permisan','ayo-import-gunung-permisan','Pendakian','01a0f52e-c4f3-721e-9464-94a1a959a2e8',1,1,0),
('Gunung Permisan','ayo-import-gunung-permisan','Wisata Alam','019f1bb4-b8a0-7179-8a59-3c1858dc02ec',1,1,0),
('Gunung Kelam','ayo-import-gunung-kelam','Pendakian','01a29bd0-c893-7004-bed9-f496c48b1c9e',1,1,0),
('Gunung Kelam','ayo-import-gunung-kelam','Wisata','01a29bd4-5221-7107-a3f1-bc6abf573111',1,1,0),
('Gunung Baung','ayo-import-gunung-baung','Gunung Baung','019eac5f-5a4c-758d-ab17-b9538d78e1a7',1,1,0),
('Gunung Maras','ayo-import-gunung-maras','Gunung Maras','019f1bcb-d3f2-7049-b1d2-65ea773ca97b',1,1,0),
('Gunung Api Banda','ayo-import-gunung-api-banda','Nusantara','01a0a251-9222-753e-8cc5-0317286468c5',1,1,0),
('Puncak Ahuawali','ayo-import-puncak-ahuawali','Ahuawali','019f222f-8c07-7357-b3a5-c63a316ca845',1,1,0),
('Loji','ayo-import-loji','Loji','01a0c1dd-0cfe-732a-ad37-38d0b8e59c2e',1,1,0),
('Sukamantri','ayo-import-sukamantri','Kabut Pinus','019f4562-7f6f-73d9-b5dc-c5fdf472343b',1,1,0),
('Curug Nangka','ayo-import-curug-nangka','Kalimati Zipline','019da899-aefc-71bd-bdbe-a72f66268ab5',1,1,0);

START TRANSACTION;
INSERT INTO categories(name,config,active)
SELECT 'Taman Nasional','{"adapter":"ayo","base":"https://api.ayoketamannasional.kehutanan.go.id","ttl":300}',1
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name='Taman Nasional');
SET @cat=(SELECT id FROM categories WHERE name='Taman Nasional' AND JSON_UNQUOTE(JSON_EXTRACT(config,'$.adapter'))='ayo');
INSERT INTO areas(category_id,name,active)
SELECT @cat,'Ayo ke Taman Nasional',1
WHERE @cat IS NOT NULL AND NOT EXISTS (SELECT 1 FROM areas WHERE category_id=@cat AND name='Ayo ke Taman Nasional');
SET @area=(SELECT MIN(id) FROM areas WHERE category_id=@cat AND name='Ayo ke Taman Nasional');

-- Only create a destination when at least one supplied UUID is missing.
-- Explicit comparison collation also supports older databases using utf8mb4_general_ci.
-- Existing database columns are not altered.
INSERT INTO destinations(area_id,name,alias,slug,api_mode,config,active)
SELECT @area,i.name,i.name,i.slug,'custom',
 CASE WHEN i.slug='gunung-semeru-tn-bromo-tengger-semeru'
 THEN '{"adapter":"ayo","base":"https://api.ayoketamannasional.kehutanan.go.id","ttl":300}'
 ELSE '{"adapter":"ayo","uid_only":true,"ttl":300}' END,1
FROM vista_ayo_import i
WHERE @area IS NOT NULL
 AND NOT EXISTS (SELECT 1 FROM counters l WHERE l.uid=i.uid COLLATE utf8mb4_unicode_ci)
 AND NOT EXISTS (SELECT 1 FROM destinations d JOIN areas a ON a.id=d.area_id WHERE a.category_id=@cat AND d.slug=i.slug COLLATE utf8mb4_unicode_ci)
GROUP BY i.name,i.slug;

-- Keep existing UUIDs, including disabled ones and all administrator edits.
-- A pre-existing slug with another adapter is not reused.
INSERT INTO counters(destination_id,name,uid,duration,min_booking,low_quota_threshold,quota_enabled,active)
SELECT d.id,i.via,i.uid,i.duration,i.min_booking,20,i.quota_enabled,1
FROM vista_ayo_import i
JOIN destinations d ON d.id=(
 SELECT MIN(d2.id) FROM destinations d2 JOIN areas a ON a.id=d2.area_id
 WHERE a.category_id=@cat AND d2.slug=i.slug COLLATE utf8mb4_unicode_ci
 AND (d2.api_mode='inherit' OR JSON_UNQUOTE(JSON_EXTRACT(d2.config,'$.adapter'))='ayo')
)
WHERE NOT EXISTS (SELECT 1 FROM counters l WHERE l.uid=i.uid COLLATE utf8mb4_unicode_ci);
COMMIT;

-- Audit: should report 47 present UUIDs. Existing rows retain previous settings.
SELECT COUNT(*) AS supplied_uuids,
 SUM(EXISTS(SELECT 1 FROM counters l WHERE l.uid=i.uid COLLATE utf8mb4_unicode_ci)) AS present_uuids
FROM vista_ayo_import i;
DROP TEMPORARY TABLE vista_ayo_import;
