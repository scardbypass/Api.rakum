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
