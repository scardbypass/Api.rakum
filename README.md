# Vista API — TravelSlot

Platform pengecekan kuota wisata berbasis web/PWA dan REST API. **Development preview, belum siap produksi.**

## Struktur

| Path | Fungsi |
|---|---|
| `backend/` | Fastify REST API, autentikasi, adapter sumber, pengujian |
| `frontend/` | React, admin, kalender, API playground, PWA |
| `schema.sql` | Skema MariaDB untuk instalasi baru |
| [docs/API.md](docs/API.md) | Referensi endpoint dan contoh request/response |
| [docs/test-results.txt](docs/test-results.txt) | Hasil pengujian lokal adapter |

## Instalasi lokal

Prasyarat: Node.js 22, MariaDB, Redis. Gunakan database baru dan akun database khusus, jangan gunakan database proyek lain.

```bash
sudo mariadb < schema.sql
cd backend
npm install
cp .env.example .env
# Edit .env: kredensial database dan JWT_SECRET acak (openssl rand -hex 32)
read -s ADMIN_PASSWORD; export ADMIN_PASSWORD
npm run admin -- admin@example.com
unset ADMIN_PASSWORD
npm start
```

Terminal lain dari root proyek:

```bash
cd frontend
npm install
npm run dev
# Build: npm run build
```

Backend default port 3118. Untuk deployment, sajikan frontend dist melalui Nginx HTTPS dan proxy /api/ ke backend.

## Pengujian

```bash
node --test backend/test/*.test.js
cd frontend && npm install && npm run build
```

Pengecekan lokal terakhir: 12/12 unit test lulus dan production build frontend berhasil. Fixture kalender dan respons kuota masih simulasi; integrasi sumber live, database/cache, dan end-to-end belum diuji.

## Alur dan keamanan

Kategori → kawasan → destinasi → loket. Destinasi dapat mewarisi API kategori atau menggunakan adapter khusus. Kuota diminta per bulan, tanpa polling. Redis menyimpan cache sementara. Lisensi aktif diperlukan untuk kuota/API key. Jangan commit .env atau kredensial. SOURCE_ENABLED=false secara default; aktifkan hanya setelah izin dan kontrak upstream diverifikasi. Custom adapter mendukung mapping JSON dasar, bukan seluruh format provider.

## Roadmap

- Pengujian live upstream dengan izin, integrasi MariaDB/Redis dan build frontend.
- Hardening egress/SSRF, rate limit upstream global, sesi, verifikasi kontak, 2FA.
- QRIS/webhook, pengelolaan lisensi lengkap, monitoring dan PWA lanjutan.
- Deployment staging, pengujian end-to-end, kemudian produksi.

## Windows / VS Code (V8)

Install Node.js 22 and Docker Desktop with Compose v2, then open this folder in VS Code. Run `setup.bat` once and `start.bat` afterwards. Database uses localhost:3307, Redis localhost:6380, backend 3118, frontend 5173. Setup generates local random secrets and preserves existing configuration. Create admin in a separate CMD terminal:

```cmd
cd backend
set "ADMIN_PASSWORD=YOUR_UNIQUE_PASSWORD_AT_LEAST_12_CHARS"
npm run admin -- admin@example.com
set "ADMIN_PASSWORD="
```

Use your own password, not the placeholder. Login at http://localhost:5173. To stop, close both application terminals with Ctrl+C and run stop.bat. Database volume is retained. Source API remains disabled by default; only enable with permission. Docker initialization applies schema only to a fresh volume. This is a development package, not production-ready. See test results for verified and unverified components.

## V8 minimum booking
Rakum: min_booking=2; quota 1 returns full, quota remains 1, bookable=false. Admin counters can configure min_booking and low_quota_threshold. Existing databases: apply migrations/008-min-booking.sql once. Limited status is bookable.

## V10 — BayarGO QRIS dan mode gelap

Upgrade existing VPS (back up database first; do not reimport schema.sql):
```bash
cd ~/travelslot
git pull --ff-only origin main
sudo mariadb travelslot < migrations/010-license-orders.sql
npm --prefix frontend ci
npm --prefix frontend run build
nano backend/.env
# Add BAYARGO_ENABLED=true and BAYARGO_SECRET_KEY=<your merchant secret>
# Only enable after approving the merchant's Platform QRIS configuration.
pm2 restart travelslot-api --update-env
```
If using a different DB name, replace `travelslot` in the migration command. Leave the old plans, users, changes to .env, and existing orders untouched. In Admin → Lisensi, disable unwanted packages and edit days/price. The user only sees active plans. Payment amounts including provider fees are displayed separately when returned. Theme preference stays on the device.

No real payment is created during tests. BayarGO requires an approved and active merchant key and Platform QRIS capability. The backend uses payment-detail polling instead of a webhook. Live gateway and MariaDB transactional integration must be verified in staging before commercial launch. Keep secret keys only in the server .env, never share or commit them.

## V11 — Kawasan, trial, profil dan navigasi

Existing VPS, run from the project root. Keep a database backup before the migration. Use a subshell for the restrictive backup umask so it does not affect the public frontend build.

```bash
cd ~/travelslot
(umask 077; mariadb-dump travelslot > ~/travelslot-backup-v10.sql)
git pull --ff-only origin main
mariadb travelslot < migrations/011-trial-settings.sql
npm --prefix frontend ci
(umask 022; npm --prefix frontend run build)
find frontend/dist -type d -exec chmod 755 {} +
find frontend/dist -type f -exec chmod 644 {} +
pm2 restart travelslot-api --update-env
pm2 save
```

- Admin catalog has three visible levels only: Kawasan, Destinasi, Loket.
- Hidden legacy areas remain for data/REST compatibility; no migration deletes existing catalog rows.
- Admin → Pengguna: switch Trial 7 hari. Default OFF. Applies to newly registered accounts only.
- Account → Edit profil: edit name, owner and WhatsApp. No verified WhatsApp identity yet.
- Developer API includes request samples in cURL, Node.js, Python, PHP, and a live request tester.
- Native-style bottom navigation uses a sliding active indicator with reduced-motion support.

## V12 — Vista API branding
The user navigation now has four tabs: Beranda, Kalender, API, Akun. License purchase and history remain available through the header's expiry indicator and the Account page. New mountain/API logo is bundled locally, with 192px and 512px PNG app icons. The database, old session storage key and backend API paths are unchanged.

## V13 — Source form and payment settings

Existing server upgrade:
```bash
cd ~/travelslot
(umask 077; mariadb-dump travelslot > ~/travelslot-backup-v12.sql)
git pull --ff-only origin main
mariadb travelslot < migrations/011-trial-settings.sql
mariadb travelslot < migrations/013-payment-settings.sql
npm --prefix backend install
npm --prefix frontend ci
(umask 022; npm --prefix frontend run build)
find frontend/dist -type d -exec chmod 755 {} +
find frontend/dist -type f -exec chmod 644 {} +
pm2 restart travelslot-api --update-env
pm2 save
```
Use the Admin → Pengaturan tab: Trial 7 hari plus a single payment mode (BayarGo QRIS, manual WhatsApp, off). The new table does not overwrite existing .env payment configuration. Secret keys entered in admin are encrypted at rest; do not change the encryption seed or merchant without planning for pending orders. Do not put secrets in chat or in source configs. Manual purchase is only a contact link; admin must manually adjust expiry.

Source configuration has form fields with optional advanced JSON. The HTML adapter reads one static numeric value from an authorized site; it is not a universal browser scraper. New hosts still need VPS-side SOURCE_HOSTS approval and a backend restart. Existing sources and data remain intact. Source validation uses an HTTPS origin (no base path; put path in endpoint).

Tests use mocked gateway and local HTML fixtures, not live sources or payments.

## Import katalog Ayo ke Taman Nasional (47 UUID)

Data yang diberikan pemilik proyek: 47 loket, 31 nama destinasi unik. 22 loket dilaporkan memiliki angka kuota; 25 lain dimasukkan dengan pengecekan kuota nonaktif sampai diuji. Bukan hasil verifikasi live baru. Migrasi mempertahankan UUID serta pengaturan katalog yang sudah ada (termasuk Rakum, minimum 2 slot).

Di VPS yang sudah menggunakan skema terbaru:

```bash
cd ~/travelslot
git pull --ff-only origin main
(umask 077; mariadb-dump --single-transaction travelslot > ~/travelslot-before-ayo-import.sql)
mariadb travelslot < migrations/020-ayo-uuid-catalog.sql
npm --prefix frontend run build
find frontend/dist -type d -exec chmod 755 {} +
find frontend/dist -type f -exec chmod 644 {} +
pm2 restart travelslot-api --update-env
pm2 save
```

Jalankan migrasi setelah skema/migrasi sebelumnya. Audit SQL menampilkan 47 UUID bila semuanya terpasang. Ulang migrasi secara berurutan aman karena UUID lama tidak ditimpa; jika kategori Taman Nasional telah memakai adapter lain, impor tidak menimpanya. Admin dapat menguji setiap UUID di Uji koneksi sumber, lalu mengaktifkan pengecekan pada loket. Sumber harus diizinkan melalui SOURCE_ENABLED/SOURCE_HOSTS.

Loket baru menggunakan mode UID saja karena slug resmi tidak diberikan (kecuali Rakum); durasi awal Kerinci dan Rakum 2 hari, lainnya 1 hari sebagai pengaturan cek sementara, bukan durasi pendakian resmi. Ubah durasi dan minimum booking setelah diverifikasi. Tidak ada inferensi hari tutup tanpa kalender resmi. Cache hasil yang sukses 300 detik. Sembalun bukan konfirmasi pembukaan Rinjani.

## V20 — Visibilitas destinasi dan ketahanan pembayaran

Admin → Katalog → Destinasi: tombol Sembunyikan/Tampilkan, pencarian, filter status.
Admin → Lisensi: Cek PG dan Pulihkan untuk transaksi yang kehilangan ID BayarGo.
Jangan membuat pembayaran ulang jika transaksi lama masih tidak pasti. Cocokkan
merchant reference di dashboard BayarGo sebelum pemulihan. Admin → Pengaturan
tetap menyediakan BayarGo QRIS, manual WhatsApp, dan off.
Tidak perlu migrasi database baru jika sudah memakai skema V19. Upgrade dengan
git pull, build frontend, chmod artefak dist, restart travelslot-api dan pm2 save.
Uji memakai merchant sandbox/yang diizinkan sebelum mengaktifkan pembayaran nyata.

## V21 — Countdown pembayaran

Jalankan migrasi tambahan sebelum restart backend:
```bash
mariadb travelslot < migrations/021-payment-expiry.sql
```
Kolom baru nullable; tidak mengubah masa aktif akun, transaksi, atau paket yang
sudah ada. Waktu expire mengikuti `payment.expires_at` dari BayarGo, bukan
pengaturan durasi lokal. User dan admin melihat deadline dalam WIB; ketika timer
nol, QR dan tautan pembayaran disembunyikan sementara pengecekan status tetap
berjalan. Gunakan prosedur build dan restart V20 seperti biasa.

### V22 — Admin console
- Pencarian kawasan, destinasi (alias/slug), loket (UID/nama destinasi), pengguna, serta transaksi lisensi.
- Edit katalog menggunakan tampilan khusus; kembali ke daftar setelah simpan.
- Role admin/user bisa diubah untuk akun lain, dengan audit dan invalidasi sesi.
- Pengaturan pembayaran lebih ringkas, tersedia trial, BayarGo, manual, dan nonaktif.
- Pembatalan BayarGo GoPay QRIS oleh pemilik atau admin; worker memeriksa deadline dan status provider.
- Tidak ada migrasi database baru pada V22. Pastikan migrasi V21 payment expiry telah diterapkan.
- Uji: `node --test backend/test/*.test.js` lalu `npm --prefix frontend run build`.

### V23 — Responsive UI refresh
A single light/dark design system replaces the accumulated CSS rules. Mobile navigation,
calendar, account, developer docs, license checkout and admin pages share consistent
controls and spacing. Catalog edits use a full-screen mobile sheet (dialog on desktop),
with compact icon actions and an expandable sync panel. Existing API contracts and
database schema are unchanged. Build with `npm --prefix frontend run build`.

## Vista Bot — WhatsApp terintegrasi

Bot Baileys 7.3.1 berjalan di proses backend yang sama. Admin → Pengaturan → Bot WhatsApp: nomor, QR/pairing code, status, reconnect, pause dan hapus sesi. Pengguna → Akun → Vista Bot. Akses kalender mengikuti lisensi, katalog dan cache web.

Upgrade: jalankan migrasi `022-whatsapp-bot.sql` dan instal dependency backend sebelum restart PM2. Lihat [panduan WhatsApp dan kontrak API](docs/WHATSAPP.md). Pengujian lokal: 70 unit test lulus dan build React berhasil; pairing WhatsApp serta database/Redis VPS belum diuji langsung.

### Arsip invoice (admin)

Jalankan `mariadb travelslot < migrations/023-license-order-archive.sql` sebelum restart backend versi ini (instalasi baru menggunakan schema.sql). Di Admin → Lisensi → Transaksi lisensi, pilih invoice gagal, batal atau kedaluwarsa dan tekan **Arsipkan**. Invoice pending harus diperiksa/dibatalkan melalui BayarGo dahulu. Tab Arsip memungkinkan pemulihan satu atau banyak invoice. Invoice lunas/refund tidak dapat diarsipkan; perubahan tercatat di audit_logs. Data transaksi tidak dihapus.

Invoice pending lama tanpa ID BayarGo: Admin → Lisensi → Transaksi lisensi → **Batalkan invoice**. Periksa merchant reference di dashboard BayarGo; jika tidak ada transaksi, konfirmasi lalu pilih **Batalkan & hapus**. Ini pembatalan lokal yang diaudit, bukan pembatalan PG. Bila ada ID pembayaran, gunakan Pulihkan ID PG. Tidak ada migrasi tambahan setelah 023.


Checkout tanpa ID/QR pembayaran otomatis kedaluwarsa secara lokal setelah 20 menit (worker 30 detik serta refresh riwayat). Riwayat dan merchant reference tetap ada untuk rekonsiliasi; deadline/status pembayaran BayarGo tidak dipalsukan. Tidak perlu migrasi tambahan.

### QRIS provider BayarGo (admin)

Existing MariaDB: run `mariadb travelslot < migrations/024-qris-provider.sql` before restarting the upgraded backend. In Admin → Pengaturan → Pembayaran lisensi, choose the QRIS provider marked active in your BayarGo merchant dashboard (Mandiri, GoPay or ShopeePay), then save. Database selection overrides `BAYARGO_QRIS_PROVIDER` for new checkouts; existing linked payments remain reconciled by payment ID and new checkout attempts retain their selected provider across retries. Vista does not detect merchant availability automatically. Direct cancellation is currently implemented only for GoPay; other providers continue gateway status verification. Do not create replacement orders for ambiguous payment attempts until reconciled.

### Hosted BayarGo checkout

Vista opens the official `payment_url` returned by `POST /payments` after successful invoice creation, for pending payments on the recognized BayarGo checkout hosts. When the API does not supply that URL, Vista can display the returned QRIS instead. The provider is chosen before creation (see [Create Payment](https://docs.bayargo.id/using-platform/create-payment)); the documented endpoint does not expose an unspecified-provider checkout. Returning to Vista restores the active invoice, and license activation continues to require verified gateway status. Admin-archived unpaid invoices remain in the admin Archive tab.

### Multiple BayarGo payment channels

For existing MariaDB deployments apply migrations `024-qris-provider.sql` (if not already applied) and `025-payment-methods.sql` before restarting. In Admin → Pengaturan → Pembayaran lisensi → BayarGo, check only the methods active on the merchant dashboard. Old installations keep their existing QRIS selection until changed. New invoices freeze a validated method ID and server-side package price; the customer chooses the method before Vista opens the returned hosted checkout URL. If no hosted URL is supplied, documented QRIS, virtual-account or Bank Jago instructions can be displayed. The provider's actual status and expiry are authoritative; Vista locally expires only unlinked checkouts after 20 minutes. Direct cancellation remains limited to GoPay QRIS. No online payment-method discovery or merchant-account-slot integration is implemented. Verify each enabled channel with a real test transaction in staging.

Security review: updated @fastify/jwt to 10.2.10, restricted verification to HS256, prevented shared caching of private API responses and bounded HTML parsing to two isolated workers (3s deadline, 64 MB old-generation heap each). Online npm audit still reports HTML parser dependency advisories; the worker mitigation does not patch those libraries. Avoid configuring untrusted HTML sources. Install the updated backend lockfile before restart.

### Vista invoice unique amount

Apply `mariadb travelslot < migrations/026-license-unique-code.sql` on an existing database. New automatic payment orders add a random Rp100–999 code to the server-side plan price before creating the BayarGo payment. MariaDB advisory locking serializes new amount allocations; pending invoices and unlinked orders created within the last 24h reserve their requested amounts. Existing invoice amounts are unchanged (code 0). The checkout displays the code separately and the gateway may add its own fees or transfer code. Payment fulfillment always checks the provider ID, merchant reference, original amount and status rather than matching amounts alone. Gateway-added fees can change the final payable amount. Never match transactions solely by the final amount.
