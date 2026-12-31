# Vista Bot (Baileys)

Bot runs in the existing Fastify process (one PM2 instance, fork mode). No external bot process. Use a dedicated WhatsApp number; Baileys is an unofficial linked-device client and WhatsApp may restrict/disconnect it. No group replies, broadcasts or automatic booking.

## Installation
From the project root:
```sh
mariadb travelslot < migrations/022-whatsapp-bot.sql
npm --prefix backend ci
npm --prefix frontend ci
npm --prefix frontend run build
find frontend/dist -type d -exec chmod 755 {} +
find frontend/dist -type f -exec chmod 644 {} +
pm2 restart travelslot-api --update-env
pm2 save
```
Admin → Pengaturan → Bot WhatsApp. Save international phone, then QR or Pairing code. Scan via WhatsApp → Linked devices; wait for Online. QR may omit expected phone; on success the connected number is recorded. Pause retains credentials; reconnect resumes; delete removes local credentials and attempts logout when online. If offline, remove the old linked device in WhatsApp itself. Do not expose or copy backend/.vista-wa. Keep it outside nginx's document root, back it up securely only if necessary. Single-process deployment only; don't run a second instance against the same auth directory.

Users: Akun → Vista Bot → Hubungkan WhatsApp → send prefilled link message within five minutes. This verifies ownership of the sending WhatsApp identity; the unverified profile phone is not used for authentication. Subsequent visits can open the bot directly. Unlink in Akun. No license purchase required to link, but calendar access checks current license and suspension on each message.

## Commands
- menu: OT name, remaining days, active destinations.
- rakum / ranu kumbolo: calendar this month (Asia/Jakarta).
- rakum 3: nearest upcoming March (including current month).
- Argopuro: list available active routes; Bremi or Baderan selects route.
- Bremi 3: March on that route.
- Number from menu: destination selection.
- Full/closed/unknown/error are distinct; the same server quota rules and cache as the web apply.

## REST (web JWT only; Bearer JWT)
| Method | Path | Body / result |
|---|---|---|
| GET | /api/v1/admin/bot | status, phone, actual_phone, qr, pairing_code, registered, error |
| PATCH | /api/v1/admin/bot | {"phone":"6281234567890"} |
| POST | /api/v1/admin/bot/action | {"action":"qr"}; pair, reconnect, pause, delete |
| GET | /api/v1/bot | {"connected":true,"phone":"6281234567890","linked":false} |
| POST | /api/v1/bot/link | {} → {"url":"https://wa.me/…","expires_in":300} |
| DELETE | /api/v1/bot/link | {"ok":true} |

Admin routes require administrator role. Never log, share or cache QR/pairing codes or link URLs. User tokens are one-time Redis keys, consumed atomically. Example status and phone above are synthetic, not real connection results.

### Troubleshooting QR / pairing

The admin action returns once the socket is started. Status polling adapts to the connection: 1.5 seconds during linking/connecting/reconnecting, 30 seconds when online, 15 seconds when offline or in error. The account view uses 60 seconds online and 30 seconds offline. Polls pause when the tab is hidden or the component is unmounted, refresh immediately when visible again, and never overlap. Request errors back off to 15–60 seconds. Routine GET status logs use warning level; action and warning/error logs remain enabled. Wait for the actual QR event; the image is generated locally in the browser. Pairing code is requested once when WhatsApp emits the pairing-ready QR event; a new user action can retry. The two modes are mutually exclusive. Scan a QR using WhatsApp on another screen, or choose pairing code when administering from the same phone. Code and QR values are never sent to server logs.

If no QR arrives, the UI reports the connection phase and safe error codes. For network failures, check VPS DNS and outbound TCP 443 to web.whatsapp.com:
```sh
getent ahosts web.whatsapp.com
curl -Iv --connect-timeout 10 https://web.whatsapp.com/
pm2 logs travelslot-api --lines 80 --nostream
```
An HTTP response alone does not prove the WhatsApp WebSocket can authenticate. No firewall inbound port is needed. If WhatsApp rejects the connection (e.g. HTTP 405), check the pinned Baileys release compatibility before upgrading; do not disable TLS validation. Do not share QR or pairing code values.

### Baileys 7.3.1

Pinned dependency upgraded from 7.0.0-rc14 to 7.3.1 (Node >=20). The installed library supplies the WhatsApp Web protocol version. Socket listeners are attached before calling connect(), and Vista remains responsible for reconnecting. Run npm --prefix backend ci after pulling. If 405 persists, inspect safe diagnostics first; if no device has ever been linked and old credentials remain, use Hapus sesi in the admin before linking again. Do not remove a functioning session.

### Personalized calendar image

The bot sends a single PNG calendar for quota commands (e.g. `rakum 1` and `Bremi 3`). Each date is aligned to the correct weekday, and multi-day dates include the end date, including month changes. It uses the account's current verified-linked OT name as a subtle repeating watermark and footer. The name is sourced from that account in the database, not a chat command. The existing quota service determines status and minimum booking, so Rakum quota 1 remains FULL. Missing dates show no data; source errors are distinct. The image is created per request in memory; only quota data uses the shared cache. If image rendering fails, the bot falls back to text without disrupting the server.

Install the native canvas dependency with `npm --prefix backend ci` on the VPS. On Debian, ensure a system sans-serif font is installed (e.g. `apt install fonts-dejavu-core` if fonts are missing). No extra PM2 process or database migration is needed. Calendar photos may be compressed by WhatsApp, and the watermark is attribution rather than copy protection.

The image caption includes every date and its quota/status as copyable text. Cross-month end dates include the destination month. Exceptionally long lists are sent as a separate text message immediately after the image, without dropping any dates.

### Quick commands and progress

Destination names and aliases automatically accept the name without a leading Gunung, Bukit, Puncak or Pucak (e.g. `rinjani 3`, `raya`, `salak 1`). Full names remain valid and collisions show choices. The menu uses a Jakarta-time license expiry and numbered short destination names; duplicates display full names. A progress message is sent before each quota request, including requests that hit cache. Multi-route destinations first display the route list.
