# TravelSlot V7 API
Base: /api/v1. JSON, HTTPS. Authorization: Bearer <JWT or ts_ key>. Admin routes require admin JWT. Quota and key generation require active license. API keys are shown once and rotation revokes the previous key. Global rate limit: 60/minute (initial configuration).

| Method | Path | Body/query |
|---|---|---|
| POST | /register | name,email,password (12+),phone |
| POST | /login | email,password |
| GET | /me | none |
| POST | /key | {} |
| GET | /destinations | none |
| GET | /destinations/:id/counters | destination numeric ID |
| GET | /quota | counter numeric ID, month YYYY-MM |
| GET | /admin/users | none |
| PATCH | /admin/users/:id | name,owner,email,phone,password,suspended,expires_at,api_enabled (optional) |
| GET/POST | /admin/catalog/:table | table: categories,areas,destinations,counters |
| PATCH/DELETE | /admin/catalog/:table/:id | fields to update / no body |
| POST | /admin/source-test | config,slug,uid,start,end |

## Examples
```sh
curl -H 'Authorization: Bearer YOUR_API_KEY' 'https://YOUR_DOMAIN/api/v1/quota?counter=1&month=2027-01'
```
Illustrative response (not live):
```json
{"month":"2027-01","dates":[{"start":"2027-01-07","end":"2027-01-08","status":"available","quota":172}],"checked_at":"2026-12-29T00:00:00Z"}
```
Actual monthly response contains all days. Status: available, limited, full, closed, past, unknown, error. Null quota means unknown/not applicable. 200 success; 400 invalid input; 401 authentication; 403 forbidden/license; 404 missing; 409 child records; 429 limit; 502 upstream; 503 disabled; 500 unexpected. Error body Fastify JSON with message/statusCode.

## Catalog fields
categories: name,config,active. areas: name,category_id,active. destinations: name,area_id,alias,slug,api_mode (inherit/custom),config,active. counters: name,destination_id,uid,duration,active. Config is JSON object, not a string.

## Adapter
Ayo: {"adapter":"ayo"}. Custom example: {"adapter":"custom","base":"https://example.com","quota":"/quota?date={start}","method":"GET","quotaPath":"data.remaining","ttl":120}. POST payload may be JSON object with placeholders {uid}, {slug}, {start}, {end}. Optional successPath must point to boolean true. Custom adapter supports integer quota via dot path only; provider authentication, custom calendar status mapping, multi-ticket selection and other response formats need additional code. Do not set custom calendar unless needed: only Ayo calendar is interpreted. Configure SOURCE_HOSTS explicitly with trusted public hosts; SOURCE_ENABLED=false by default. Do not enable without permission and validation. Network egress restrictions recommended. Test upstream returns normalized quota and elapsed_ms, not raw sensitive upstream body. Frontend playground displays actual HTTP status, response and duration.

V7: API keys are restricted to the three catalog/quota read endpoints and require an active license. `/health` is an unauthenticated liveness check, not a database readiness check. Local frontend URL: http://localhost:5173. Upstream remains disabled by default.

## V8 minimum booking
Rakum: min_booking=2; quota 1 returns full, quota remains 1, bookable=false. Admin counters can configure min_booking and low_quota_threshold. Existing databases: apply migrations/008-min-booking.sql once. Limited status is bookable.

## V10 — Lisensi dan BayarGO

All routes below require a login JWT; admin routes additionally require admin role.
The API key (`ts_`) cannot purchase or manage licenses.

| Method | Path | Request / purpose |
|---|---|---|
| GET | /plans | Active plans only, and whether checkout is configured |
| GET | /license/orders | Current user's latest orders |
| POST | /license/orders | `{id: UUID, plan_id: integer}`; reuse the same ID to retry |
| POST | /license/orders/:id/check | Verify order through BayarGO |
| GET | /admin/plans | All packages including hidden ones |
| POST | /admin/plans | `{days,price,active}` |
| PATCH | /admin/plans/:id | `{days,price,active}` |
| GET | /admin/license/orders | Latest 200 payment records |

Example, active plans:
```json
{"enabled":true,"plans":[{"id":1,"days":30,"price":100000}]}
```

Example checkout (illustrative; **creates a real payment if enabled**, not a test):
```sh
curl -X POST https://YOUR_DOMAIN/api/v1/license/orders \
  -H 'Authorization: Bearer YOUR_LOGIN_JWT' \
  -H 'Content-Type: application/json' \
  -d '{"id":"389d8032-4fb8-401f-aab6-a8810dfd9b5a","plan_id":1}'
```
Example response (simulated):
```json
{"id":"389d8032-4fb8-401f-aab6-a8810dfd9b5a","plan_id":1,"days":30,"amount":100000,"total_amount":101000,"status":"pending","provider_status":"pending","payment_url":"https://example.com/payment","qris_image_url":null,"qris_payload":null,"paid_at":null}
```

Admin can edit the existing plan or set `active:false` to hide it. Existing orders keep their price and duration. New checkout uses BayarGO Platform Payments `POST /payments`, QRIS, IDR, Bearer secret and a stable Idempotency-Key. The backend verifies `GET /payments/{payment_id}`, matches order reference, provider ID, currency, method and amount, then updates the order and user in one MariaDB transaction under row lock. Only paid/settled can activate; repeat checks cannot extend the same order again. Existing expiry is extended from the later of its current value and UTC now.

A background worker checks pending orders with a provider ID every 30 seconds (up to 20 per pass); the UI can also check. Webhook is not implemented: the payment detail endpoint is the source of truth. If creation failed before the provider ID was saved, resume from the same order (same idempotency key) in the payment history. Refund handling requires manual administrative review; this release does not issue refunds or revoke license days.

Official contract: https://docs.bayargo.id/openapi/core-api.yaml

## V11 — Developer quick start

Base URL (production): `https://vista.scard-project.id/api/v1`.
Use a server-side environment variable `VISTA_API_KEY`; never embed your secret in a website or app distributed to users. Generate/rotate the key from the account's API page. Rotating immediately invalidates the old key. Trial accounts have the same API access while their license is active.

### 1. Find a destination

```bash
curl -H "Authorization: Bearer $VISTA_API_KEY" \
  'https://vista.scard-project.id/api/v1/destinations'
```

Example response (illustrative):
```json
[{"id":1,"name":"Ranu Kumbolo","alias":"rakum semeru","area":"TN Bromo Tengger Semeru","category":"Taman Nasional"}]
```
`category` is the Kawasan shown in V11. The legacy `area` field remains for old clients.

### 2. Find a counter (loket)

```bash
curl -H "Authorization: Bearer $VISTA_API_KEY" \
  'https://vista.scard-project.id/api/v1/destinations/1/counters'
```
```json
[{"id":1,"name":"Ranupani","duration":2,"min_booking":2,"low_quota_threshold":20}]
```
Use the returned numeric ID, not the external UID.

### 3. Fetch the monthly calendar

```bash
curl --max-time 180 -H "Authorization: Bearer $VISTA_API_KEY" \
  'https://vista.scard-project.id/api/v1/quota?counter=1&month=2027-01'
```
```json
{
  "month": "2027-01",
  "dates": [
    {"start":"2027-01-07","end":"2027-01-08","status":"available","quota":172,"min_booking":2,"bookable":true},
    {"start":"2027-01-08","end":"2027-01-09","status":"full","quota":1,"min_booking":2,"bookable":false},
    {"start":"2027-01-09","end":"2027-01-10","status":"closed","quota":null,"min_booking":2,"bookable":false}
  ],
  "checked_at":"2027-01-01T00:00:00.000Z"
}
```
This is simulated, shortened sample data. Actual results include every start date. `bookable` indicates sufficient reported slots, not a guaranteed reservation. A real booking must be completed through the applicable official booking system.

| Field/status | Meaning |
|---|---|
| start/end | Inclusive date range, YYYY-MM-DD, Jakarta calendar |
| available | Enough reported slots |
| limited | Low reported quota but meets minimum |
| full | Zero or below minimum (Rakum: 1 slot is full) |
| closed | Administrative closure or outside booking window |
| past | Start date has passed |
| unknown | No data for the date; not proof of closure or full quota |
| error | Source error, not evidence of full quota |
| quota | Original remaining slots, or null if unknown/not applicable |
| checked_at | ISO timestamp of source check; use cache, avoid repeated calls |

### Node.js / WhatsApp bot

```js
const base = 'https://vista.scard-project.id/api/v1';
const query = new URLSearchParams({counter:'1',month:'2027-01'});
const response = await fetch(base + '/quota?' + query, {
  headers: {Authorization: 'Bearer ' + process.env.VISTA_API_KEY},
  signal: AbortSignal.timeout(180000)
});
if (!response.ok) throw new Error('Vista HTTP ' + response.status);
const data = await response.json();
const available = data.dates.filter(day => day.bookable);
console.log(available);
```

### Python

```python
import os, requests
response = requests.get(
    "https://vista.scard-project.id/api/v1/quota",
    params={"counter": 1, "month": "2027-01"},
    headers={"Authorization": "Bearer " + os.environ["VISTA_API_KEY"]},
    timeout=180
)
response.raise_for_status()
print([d for d in response.json()["dates"] if d["bookable"]])
```

### Web account and trial configuration

| Method | Path | Access | Body / response |
|---|---|---|---|
| GET | /trial | Public | `{"enabled":false,"days":7}` |
| GET | /me | Login JWT | Account, owner, phone, expires_at, trial_granted_at |
| PATCH | /me | Login JWT | Edit own name, owner, phone; cannot change role/license/email |
| GET | /admin/trial | Admin JWT | Trial policy |
| PATCH | /admin/trial | Admin JWT | `{"enabled":true}` |

Trial defaults OFF and is only granted at registration if enabled. Disabling it stops future grants, does not revoke current trial/paid expiry. Existing users are unchanged; email uniqueness is enforced by the DB, phone verification and stronger trial abuse prevention are not yet implemented.

### Three-level catalog

Admin UI uses Kawasan (`categories`), Destinasi (`destinations`), Loket (`counters`). Existing destination and counter IDs are preserved. Create/update destinations using `category_id` instead of `area_id`; the backend resolves the hidden legacy area automatically.

Example admin create destination body:
```json
{"name":"Ranu Kumbolo","category_id":1,"alias":"rakum semeru","slug":"gunung-semeru-tn-bromo-tengger-semeru","api_mode":"inherit","config":null,"active":true}
```
Old area endpoints remain for compatibility. Deleting a category with any destination returns HTTP 409; when an administrator explicitly deletes an empty category, unused legacy areas are removed together with it. Other destination data is preserved.

## V13 — Sumber data fleksibel dan pengaturan pembayaran

### Config sumber (admin)

`GET /admin/source-info` (admin JWT) returns `{"enabled":true,"hosts":["api.ayoketamannasional.kehutanan.go.id"]}`.

Use the form under Admin → Katalog → Kawasan or a custom Destinasi. Inherited destinations use the Kawasan config only. New config presets default to 300-second shared cache. Existing cache values are unchanged.

Example for a permitted public JSON API:
```json
{"adapter":"custom","base":"https://example.com","quota":"/api/quota?date={start}&route={uid}","method":"GET","quotaPath":"data.remaining","ttl":300}
```
Expected JSON response: `{"data":{"remaining":25}}`. A POST source can supply a JSON `payload` with documented placeholders and optional boolean `successPath`.

Example for a permitted public static HTML page:
```json
{"adapter":"html","base":"https://example.com","quota":"/booking?date={start}","method":"GET","selector":"#remaining","ttl":300}
```
Expected static HTML: `<span id="remaining">25</span>`. Optional `attribute` reads a value such as `data-quota` instead of text. A selector must match exactly one element containing a nonnegative integer. Missing, nonnumeric, or ambiguous results are errors, not full quota. No browser, script execution, credential bypass, CAPTCHA bypass, or automatic discovery. JavaScript-rendered sources need an authorized JSON API or a separately designed adapter.

Only explicitly approved HTTPS origins in `SOURCE_HOSTS` are callable. Example placeholder: `SOURCE_HOSTS=api.ayoketamannasional.kehutanan.go.id,api.example.com` (replace with authorized hostname; do not add unapproved sources). IP literals, non-public DNS addresses, cross-origin redirects, and responses larger than 2 MiB are rejected. Requests remain rate-limited. HTML adapter only handles a single numeric quota, not site-specific closure rules; custom date rules require additional implementation.

### Checkout settings

| Method | Path | Description |
|---|---|---|
| GET | /admin/payment-settings | Admin-only mode, contact and has_secret; never returns key |
| PATCH | /admin/payment-settings | Admin-only; mode off/bayargo/manual, manual_phone, optional secret_key |
| GET | /plans | Active plans, mode, enabled and manual_phone only when manual |

Example response (no secret):
```json
{"mode":"manual","enabled":false,"manual_phone":"6281234567890","has_secret":true}
```
Example PATCH (switch to manual):
```json
{"mode":"manual","manual_phone":"6281234567890"}
```
For BayarGo include `secret_key` only when setting/replacing the secret. Key is encrypted with AES-256-GCM; seed is `PAYMENT_SETTINGS_KEY` or existing `JWT_SECRET`. Keep this seed stable and securely backed up; changing it prevents decrypting stored keys. The environment-based gateway remains the fallback until admin saves a mode. The saved mode overrides `BAYARGO_ENABLED`. Existing pending payments with provider IDs continue verification using the saved/legacy credential even when new checkout is off or manual. Key changes must use the same merchant to keep prior payments verifiable. Manual mode links to WhatsApp; no payment order is created and admin must confirm then extend the user's expiry manually.

## Tiket Pendakian (V14)

Provider preset: `{"adapter":"tiket","base":"https://api.tiketpendakian.com","ttl":300}`.
Obtain permission for use before enabling the third-party source. The endpoint was observed in its public web client; it is not a documented partner contract.

- In Admin → Katalog → Kawasan choose **Tiket Pendakian**.
- Destination slug = mountain UUID; counter UID = mountain gate UUID.
- Use duration 1 for daily departure availability; minimum booking is configurable per gate.
- Source host must be explicitly allowed in `backend/.env` (`SOURCE_HOSTS`, preserve existing hosts).
- Optional existing-database starter: `migrations/014-tiket-pendakian.sql`. This adds only the provider category and verified Buthak/Toyomerto route; no existing data is overwritten. Additional destinations/gates are managed through the admin catalog.
- Source calls: GET `/api/tiket/mountain?indonesia_province_id=` (mountain catalog), GET `/api/gate/{mountain_id}` (gate catalog), POST `/api/cart/ticket/show-quota` (read-only daily quota). The adapter uses only the last endpoint; list and gate lookup are manual. Body: `{"mountain_id":"{slug}","mountain_gate_id":"{uid}"}`.
- One quota request per selected route/month (shared Redis cache, default 300 seconds). Missing dates are `unknown`, not closed/full. A malformed feed fails with 502. No bookings are created.
- Frontend uses the existing calendar and does not display provider ticket prices. A single active gate is selected automatically.

Example normalized Vista response (excerpt; full response includes every day in the selected month):

```json
{
  "month":"2027-01",
  "quota_basis":"departure_date",
  "dates":[
    {"start":"2027-01-01","end":"2027-01-01","status":"available","quota":805,"min_booking":1,"bookable":true},
    {"start":"2027-01-16","end":"2027-01-16","status":"unknown","quota":null,"min_booking":1,"bookable":false}
  ],
  "checked_at":"2026-12-30T04:30:00.000Z"
}
```

Values are illustrative based on the observed feed, not a live availability guarantee.
`quota_basis=departure_date` means only departure-day availability is reported, regardless of the configured counter duration. It must not be treated as proof of availability for an entire multi-day itinerary. `bookable` denotes the local quota/minimum check, not booking confirmation. Missing days may become available in subsequent feed refreshes.

## V15: katalog Tiket Pendakian lengkap dan urutan destinasi

Apply `migrations/015-destination-order.sql` before restarting the new backend (also included in fresh schema).
After source permission is granted, apply `migrations/016-tiket-pendakian-full.sql`. It contains the public ticket catalog snapshot retrieved on 2026-12-30: 31 destinations, 49 routes, four routes flagged as publishing quotas (two belong to active destinations). It inserts missing records only, preserves local IDs, custom configurations, user data and existing ordering. Existing Buthak from migration 014 may have minimum booking 1; the source metadata reported 2, so check the existing counter manually. New records use the reported minimum. No personal data, ticket price or quota history is imported. The provider's public booking list may change; this is not automatic synchronization.

`quota_enabled` (boolean on admin counters; defaults true): false means no source request is made. The calendar returns unknown dates (past dates remain past), null quota and false bookable, plus `source_note`. A destination disabled in the source snapshot is inserted inactive; admin can review it. Source `is_available` is not used as a date-level closure flag.

### Reorder destinations (admin only)
`POST /api/v1/admin/destination-order`

Authorization: Bearer admin JWT (not a developer API key). Body:

```json
{"id": 5, "position": 1}
```

Position is one-based in the full admin catalog, including inactive destinations. The server updates all positions transactionally and writes an audit log. Example response:

```json
{"ok":true,"order":[5,1,2,3,4]}
```

The public destination list and admin list use `sort_order,id`; inactive destinations are filtered from the public list. New destinations append at the end until explicitly moved. Use Admin → Katalog → Destinasi → Atur urutan, choose a position or use the top/up/down buttons. The order is shared across users.

## V16: sinkronisasi katalog Tiket Pendakian
Install migration `017-tiket-sync.sql` after 015 and optional 016 (fresh installs have the columns/table in schema). Existing source-inactive seed destinations are made visible once and receive a separate source status; later admin activation/deactivation and ordering are preserved by sync. Other providers are not synchronized.

Requires permission from the provider and `SOURCE_ENABLED=true` plus `api.tiketpendakian.com` in `SOURCE_HOSTS`. Auto-sync is off initially, interval defaults to 6 hours; choose 1, 3, 6, 12 or 24 hours. The backend checks the schedule once per minute. One job at a time uses a MariaDB named lock; manual requests are throttled to 5 minutes. The complete bounded source catalog is validated before one transaction, no booking or user data is requested. Existing names, aliases, admin active flag, minimum booking, route IDs and sort order stay unchanged; source-managed `quota_enabled` and source status refresh, and new destinations/routes append. Missing records stay in the catalog with unknown availability; missing routes stop quota calls. A failed source fetch does not overwrite the local catalog.

Admin JWT only:
- GET `/api/v1/admin/tiket-sync`: settings, execution status, last result, timestamps.
- PATCH `/api/v1/admin/tiket-sync`: `{"enabled":true,"interval_hours":6}`.
- POST `/api/v1/admin/tiket-sync/run`: starts background sync; HTTP 202 `{"started":true}`. HTTP 409 if busy, source disabled or cooldown. Poll GET at reasonable interval to observe completion.

Destination `source_status`: available (source currently lists booking availability), unavailable (source does not report availability), inactive (source marks record inactive), unknown (missing/unverified). None of these alone establish a calendar date is closed. Inactive provider destinations show a label and skip live quota lookup, with unknown dates. A local admin can hide any destination using its existing active flag. Source status only shown on public list for inherited Tiket Pendakian sources.

## V17: Bimawari (Gunung Sumbing via Dukuh Seman)

Official public website: https://visit.bimawari.com/ . Public client endpoints observed and read-only GET tested on 30 Dec 2026:
- GET https://visit.bimawari.com/api/public.php?action=kuota
- GET https://visit.bimawari.com/api/public.php?action=status

Both returned HTTP 200 without authentication. Example excerpt from the source (not live):
```json
{"status":"success","data":[{"tanggal":"2026-12-30","kuota_total":100,"sisa":70,"status":"BUKA"},{"tanggal":"2027-01-01","kuota_total":100,"sisa":88,"status":"BUKA"}]}
```
Status response field: `data.STATUS_JALUR` (observed BUKA). Only quota/date and trail status are consumed; no prices or booking information exposed by Vista.

The adapter uses two GET requests per uncached calendar month, shared Redis TTL default 300 seconds. The provider calendar permits up to 30 days ahead. Missing dates and dates outside that window are unknown, not full or open. Global trail closure today does not establish future date closures; explicit dated closures are respected. Malformed responses return 502. `quota_basis=departure_date` means no multi-day availability guarantee. No new automatic catalog sync; this is a single route.

After obtaining provider permission for automated/commercial use, add `visit.bimawari.com` to SOURCE_HOSTS without removing existing domains; keep SOURCE_ENABLED=true. Apply optional `migrations/018-bimawari.sql` (idempotent starter, no changes to existing data). Admin preset: `{"adapter":"bimawari","ttl":300}`. Local slug: sumbing-dukuh-seman; local UID: bimawari-dukuh-seman. Default minimum booking 1, configurable; not an upstream ID or booking guarantee. Use existing GET /api/v1/quota?counter=<local-counter-id>&month=2027-01.

This is a public website endpoint, not a documented partner API. No authorization for commercial redistribution has been verified. Merbabu, Gede Pangrango, Rinjani, Ciremai, SiPenerang and Campursari/Campurejo Prau are research candidates only; a usable public quota feed was not independently verified. Do not bypass login, CAPTCHA or access restrictions.

## V18: official information-only sources (including Rinjani)

The optional migration `019-official-notice-catalog.sql` adds nine provider categories, 11 destinations and their route or information entries. It does not overwrite other providers (including Tiket Pendakian), change user accounts, or require new schema columns. All IDs prefixed with `notice-` are local identifiers. Apply after the preceding migrations.

Source type `notice` is intentionally **not a live API**. It never connects to upstream, does not need SOURCE_ENABLED or SOURCE_HOSTS, and returns no quota counts. Admin can edit the official source URL, verification date, note and optional inclusive booking-closure dates in the source configuration form. Unverified days remain unknown, past days are past, and only a documented booking closure becomes closed. No automatic reopening or synchronization is inferred.

Official Rinjani announcement: https://www.rinjaninationalpark.id/detail/pengumuman-penutupan-jalur-pendakian-gunung-rinjani-2026 (28 December 2026). New booking ended 29 December at 23:59 WITA; six trails close 1 January–31 March 2027. Existing ticket holders may check in through 31 December and check out through 3 January as announced. Calendar labels refer to new booking, not whether existing ticket holders are on the mountain. Dates starting 1 April 2027 are unknown, not available. The eRinjani guide demonstrates Check Quota by entrance, exit and date range, but public unauthenticated quota API has not been verified.

Example category config:
```json
{"adapter":"notice","source_url":"https://www.rinjaninationalpark.id/detail/pengumuman-penutupan-jalur-pendakian-gunung-rinjani-2026","note":"Booking baru ditutup; lihat pengumuman resmi.","verified_on":"2026-12-30","closed_from":"2026-12-30","closed_until":"2027-03-31"}
```

Example response fragment, GET /api/v1/quota?counter=LOCAL_ID&month=2027-01:
```json
{"month":"2027-01","dates":[{"start":"2027-01-01","end":"2027-01-01","status":"closed","quota":null,"min_booking":1,"bookable":false}],"quota_basis":"departure_date","source_mode":"notice","source_verified_on":"2026-12-30","checked_at":null}
```
Full response also includes source_note and source_url. checked_at is null because no live source was queried. The normal auth and licensing rules apply.

Additional research destinations: Merbabu, Gede Pangrango, Prau Campurejo, Salak, Mutis, Andong (Gearberg), Penanggungan.id, Kerinci, Masurai and Danau Gunung Tujuh. These are informational only. Ayo Ke Taman Nasional loket lookups for TNKS candidates returned HTTP 503 during the check; no IDs, availability or slot counts are fabricated. Gearberg and other source sites have not provided a verified public quota API. Switch an individual destination to a validated API adapter only after verifying the source and obtaining permission. Existing active catalog entries are retained.

### Ayo Taman Nasional — mode UID saja

Konfigurasi destinasi khusus: `{"adapter":"ayo","uid_only":true,"ttl":300}`.
Tidak perlu slug resmi; slug lokal hanya pengenal katalog. Adapter memakai POST
`https://api.ayoketamannasional.kehutanan.go.id/transaksi/loket/list`.
Contoh body yang dikirim adapter (angka kuota tidak dicontohkan sebagai data live):

```json
{"loket":"019c4fa3-f8a2-7016-8350-26012c9090dd","tglStart":"2027-01-08","tglEnd":"2027-01-09"}
```

Respons sumber harus sukses dan `data.0.sisa_kuota` angka bulat nonnegatif.
Endpoint Vista tetap GET /api/v1/quota?counter=ID_INTERNAL&month=2027-01
(dengan autentikasi sesuai dokumentasi). Respons kalender berisi
`source_mode: "uid_only"` dan catatan keterbatasan kalender resmi.
Nol kuota berarti full, bukan bukti penutupan; respons gagal menjadi error,
bukan full. Loket yang pengecekannya belum aktif mengembalikan unknown.
Migration 020 mengimpor data yang diberikan pengguna, bukan bukti pengujian live.

## V20 — Visibilitas dan pemulihan pembayaran

Admin: `PATCH /api/v1/admin/catalog/destinations/:id` dengan body
`{"active":false}` menyembunyikan destinasi dari katalog pengguna, daftar jalur
dan endpoint kuota; `{"active":true}` menampilkan kembali jika kawasan aktif.
ID, loket, dan urutan tetap. Sinkronisasi Tiket Pendakian tidak mengubah flag ini.

Pembayaran: `provider_id` sekarang tersedia di riwayat pesanan. Pesanan lama
yang sudah memiliki ID provider tetap dapat diperiksa ketika pembelian baru off/manual.
Respons create yang menyatakan paid/settled hanya menyimpan ID provider; aktivasi
memerlukan hasil GET detail yang cocok. Perpanjangan berada dalam transaksi DB
bersama update status dan tidak diulang untuk pesanan lunas.
Jika POST gagal tanpa ID provider, pengguna dapat melanjutkan ID pesanan yang sama
dalam jendela aplikasi 20 menit (bukan jaminan masa berlaku idempotency dari provider).
Setelah itu admin harus mencocokkan merchant reference di dashboard merchant.
Tidak ada retry POST otomatis oleh worker.

| Method | Endpoint | Body |
|---|---|---|
| POST | /admin/license/orders/:id/check | {} untuk provider ID yang sudah tercatat |
| POST | /admin/license/orders/:id/check | {"provider_id":"UUID_PEMBAYARAN"} untuk pemulihan ID hilang |

Keduanya membutuhkan JWT admin. Backend mengambil detail dari BayarGo dan cocokkan
UUID provider, merchant reference, nominal paket, metode, dan mata uang, bukan status
yang dikirim klien. Refund tetap memerlukan peninjauan admin. Mode manual tidak
membuat transaksi PG; ubah tanggal masa aktif pengguna dengan zona WIB.
Jika kunci terenkripsi tidak terbaca, admin dapat mengganti kunci dengan secret
merchant yang sama tanpa fallback diam-diam ke merchant lain.

### V21 — Batas waktu pembayaran QRIS

BayarGo mengirim `payment.expires_at` pada respons create dan payment detail,
lihat [Create Payment](https://docs.bayargo.id/using-platform/create-payment)
dan [Payment Detail](https://docs.bayargo.id/using-platform/payment-detail).
Vista menyimpan deadline UTC pada kolom `license_orders.expires_at` (migration 021).
Respons POST/GET pesanan pengguna menyertakan `expires_at` (ISO UTC atau null)
dan `server_time` (ISO UTC), untuk countdown yang tidak bergantung sepenuhnya
pada jam perangkat. Riwayat admin juga menyertakan `expires_at`.

Contoh potongan respon simulasi:
```json
{"status":"pending","expires_at":"2026-12-04T10:30:00.000Z","server_time":"2026-12-04T10:15:00.000Z"}
```

UI menampilkan deadline dalam WIB dan menyembunyikan QR serta tautan pembayaran
ketika countdown habis. Status tidak berubah akibat timer lokal; verifikasi
BayarGo tetap berlangsung. Hanya status expired dari provider yang mengizinkan
pesanan kedaluwarsa dianggap selesai tanpa pembayaran, dan pembeli bisa memilih
paket baru jika belum membayar. Deadline yang hilang tidak diisi angka perkiraan.
Pesanan pending lama mendapatkan deadline saat detail berikutnya berhasil dicek.

### V22 – Pembatalan pembayaran lisensi dan role pengguna

Semua endpoint berikut menggunakan token login JWT (bukan API key developer).
Pembatalan tidak membuat refund, tidak mengurangi masa aktif, dan tidak mengubah status menjadi batal tanpa konfirmasi penyedia.

| Method | Endpoint | Akses |
|---|---|---|
| POST | /api/v1/license/orders/:id/cancel | Pemilik transaksi |
| POST | /api/v1/admin/license/orders/:id/cancel | Admin |
| PATCH | /api/v1/admin/users/:id | Admin |

Contoh pembatalan (tanpa payload, gunakan ID pesanan Vista):

```bash
curl -X POST "https://vista.scard-project.id/api/v1/license/orders/ORDER_UUID/cancel" \
  -H "Authorization: Bearer JWT_LOGIN"
```

Response adalah objek pesanan yang sama seperti endpoint check. Contoh ringkas (ilustrasi):
```json
{"id":"ORDER_UUID","status":"cancelled","provider_status":"cancelled","days":30,"amount":100000}
```

Server memeriksa detail BayarGo sebelum dan sesudah POST cancel memakai Idempotency-Key tetap, tanpa body. Hanya pembayaran berstatus pending dengan provider GoPay QRIS dapat dibatalkan melalui endpoint ini. Jika pembayaran ternyata sudah paid/settled, lisensi diproses sesuai status terverifikasi; tidak ada refund otomatis. Provider lain atau status refund_processing tidak dikirim ke cancel. Worker setiap 30 detik memeriksa antrean pesanan, dan mencoba pembatalan GoPay setelah deadline asli BayarGo lewat apabila masih pending. Jika belum ada deadline/status konfirmasi, tidak menebak expiry. Status expired digunakan apabila BayarGo mengonfirmasi expired.
Sumber kontrak: https://docs.bayargo.id/using-platform/cancel-payment

Contoh perubahan role (ID pengguna lain):
```bash
curl -X PATCH "https://vista.scard-project.id/api/v1/admin/users/42" \
  -H "Authorization: Bearer JWT_ADMIN" \
  -H "Content-Type: application/json" \
  -d '{"role":"admin"}'
```
Respons: `{"ok":true}`. Role valid: admin atau user. Perubahan akun sendiri ditolak (403), perubahan role membatalkan sesi target, dan audit log mencatat tindakan. Jika pembayaran belum dapat dibatalkan atau status berubah, cek status lagi sebelum membuat transaksi baru.

### Arsip invoice (admin)

Semua endpoint menggunakan prefix `/api/v1` dan Authorization Bearer token admin.

- `GET /admin/license/orders?archive=active|archived|all`: default active; maksimal 200 transaksi per tampilan. Respons setiap invoice memuat `archived_at` (null jika tidak diarsipkan) dan boolean `can_archive`.
- `POST /admin/license/orders/archive`: arsip/pemulihan atomik, 1–100 UUID per request.

Contoh body:

```json
{"ids":["389d8032-4fb8-401f-aab6-a8810dfd9b5a"],"action":"archive"}
```

Respons: `{"ok":true,"changed":1}`. Gunakan `"action":"restore"` untuk memulihkan. HTTP 400 untuk input tidak valid, 404 jika ID tidak ditemukan, 409 jika invoice tidak memenuhi syarat. Pending, lunas, refund dan status provider yang tidak konsisten tidak dapat diarsipkan. Operasi tidak menghapus data atau mengubah saldo/lisensi; invoice arsip tidak muncul dalam daftar riwayat pengguna. Rekonsiliasi yang menerima pembayaran/refund mengembalikan invoice ke daftar aktif.

#### Menutup invoice lama tanpa ID pembayaran

`POST /api/v1/admin/license/orders/:id/cancel-unlinked` (admin saja).
Body: `{"verified_no_payment":true,"archive":true}`.
Admin harus terlebih dahulu memeriksa merchant reference (UUID invoice) di dashboard BayarGo dan memastikan tidak ada transaksi pembayaran. Jika ada, gunakan endpoint pemulihan ID PG, lalu cek atau batalkan pembayaran lewat PG. Endpoint lokal hanya menerima invoice pending berumur minimal 20 menit tanpa ID/status provider, QR, tautan pembayaran atau paid_at. Tidak menghubungi PG dan tidak mengklaim status expired di PG.

Respons: `{"ok":true,"status":"cancelled","archived":true}`. Dengan archive=false, invoice batal tetap muncul di riwayat dan dapat dihapus dari riwayat kemudian. HTTP 400 jika konfirmasi tidak lengkap, 404 jika tidak ditemukan, 409 jika tidak memenuhi syarat. Audit mencatat penutupan lokal dan arsip. ID pembayaran tetap bisa dipulihkan dari Arsip bila kemudian ditemukan; transaksi pending yang valid kembali aktif, pembayaran lunas diverifikasi dan menambah lisensi tepat satu kali.

#### Diagnostik konflik BayarGo

HTTP 409 dari BayarGo diteruskan sebagai HTTP 409 Vista dengan pesan aman; jangan mengganti UUID atau idempotency key secara otomatis. Log PM2 memuat event `bayargo.request_failed` dengan `upstream_status`, `operation`, `invoice_id` jika tersedia, serta kode/pesan provider yang dibatasi dan disunting. Respons mentah, header Authorization dan Secret Key tidak dikirim ke pengguna. Untuk menemukan transaksi yang mungkin sudah dibuat, periksa merchant reference di dashboard BayarGo dan pulihkan ID pembayaran yang cocok. Konflik saja tidak membuktikan invoice telah dibatalkan, kedaluwarsa, atau lunas.


#### Batas checkout lokal 20 menit

`checkout_expires_at` (UTC) pada respons invoice adalah batas checkout Vista saat tidak terdapat ID/status provider, QR, tautan pembayaran atau paid_at. Tidak menggantikan `expires_at` dari BayarGo. Setelah 20 menit, worker lokal setiap 30 detik dan pembacaan riwayat menutup invoice tanpa bukti pembayaran sebagai `expired`; status provider tetap null. Checkout tidak mengunci pembelian paket baru, dan invoice lama tetap tersedia untuk pemulihan ID PG/rekonsiliasi atau arsip admin. Status pembayaran provider yang sudah terhubung tetap menggunakan konfirmasi BayarGo. Jika invoice lama pernah dibayar, hubungi admin sebelum membeli lagi. Tidak ada pembayaran atau refund otomatis dari proses expiry lokal.

### Visibilitas katalog publik Tiket Pendakian

Untuk adapter efektif `tiket` (konfigurasi kawasan atau custom destinasi), daftar destinasi publik hanya memuat destinasi aktif dengan setidaknya satu loket aktif yang `quota_enabled=true` (sumber mempublikasikan kuota). Daftar loket dan bot WhatsApp mengecualikan loket Tiket yang tidak mempublikasikan kuota. Permintaan langsung `GET /quota?counter=...` untuk loket tersembunyi mengembalikan HTTP 404 tanpa mengakses sumber. Adapter lain tidak berubah.

Katalog admin tetap memuat semua data; respons destinasi dan loket menambahkan `public_visible` dan `quota_hidden` (0/1). Sinkronisasi sumber dapat mengubah `quota_enabled` sehingga jalur muncul kembali otomatis, tetapi tidak mengubah flag aktif pilihan admin. Jalur yang memiliki angka kuota tetap ditampilkan saat kuota penuh/ditutup. Tidak ada data yang dihapus.
