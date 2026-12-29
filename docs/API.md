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
Actual monthly response contains all days. Status: available, full, closed, past, error. Null quota means unknown/not applicable. 200 success; 400 invalid input; 401 authentication; 403 forbidden/license; 404 missing; 409 child records; 429 limit; 502 upstream; 503 disabled; 500 unexpected. Error body Fastify JSON with message/statusCode.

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
