# Security and privacy notes

**This project has not been security-audited.** It uses sensible defaults, listed here so you can review them.

## Authentication and authorization
* **Passwords:** bcrypt (cost 12, `bcryptjs`), minimum 10 characters, 72-byte maximum (rejected, not silently truncated). A dummy hash comparison hides whether an account exists.
* **Sessions:** 15-minute signed access token (JWT HS256, issuer-checked, tied to a session id and a per-user `tokenVersion`) + a random 48-byte refresh token. Only the SHA-256 hash of the refresh token is stored. Refresh **rotates** the token; presenting an already-used token revokes **all** sessions. Logout revokes the session immediately (the access token stops working at once because every request checks the session). Changing the password signs out everywhere.
* **Authentication vs authorization are separate:** `requireUser` proves who you are; `loadOwnedDevice` proves the device is yours. Someone else's device returns the same `404` as a missing one, so ids cannot be probed. A phone number is only a login identifier - the password is always required.
* **Phones** authenticate with `Authorization: Device <deviceId>.<secret>`. The 32-byte secret is shown once at registration; only its hash is stored; comparison is constant-time. Removing the phone on the website revokes it instantly.
* **Commands:** require owner authentication + device ownership + a permitted type (`ring`, `stop_ring`, `vibrate`); carry a UUID, an expiry (default 120 s) and an optional `Idempotency-Key` (duplicate/replay protection); at most 5 active commands per phone; transitions are one-way and validated; a phone can only change the state of its own commands; the Android app additionally remembers handled command ids so a retry never rings twice. Audit entries are written to the activity log.

## Hardening in place
Helmet (CSP, no inline scripts/styles - the website is written for it), CORS **allow-list** (`CLIENT_URLS`, same-origin; localhost only outside production), rate limiting (auth 20/15 min/IP, commands 30/min, general 600/15 min), JSON body limit 20 kB, request validation on every endpoint, NoSQL-operator stripping (`$` / `.` keys), centralised error handling that hides internals in production, no passwords/tokens in logs (logger redacts sensitive keys, request bodies and query strings are never logged), HTTPS expected in production (Render terminates TLS; release Android builds refuse `http://`), Android tokens and secrets in `EncryptedSharedPreferences`, `allowBackup=false`.

## Privacy and data minimisation
* Stored: account (name, username, email/phone), hashed password, devices (name, model, OS/app version, battery, BLE flags, last seen, last location), location history (**90 days**, can be switched off), commands (30 days), activity log (180 days). Old rows are removed by MongoDB TTL indexes.
* Not stored: GPS unless the phone reports it; contacts; messages; raw Bluetooth sightings.
* **Delete account** (Settings) removes everything stored about you.
* Website tokens: the access token lives in memory; the **refresh token is kept in `localStorage`** so you stay signed in. A successful XSS attack could steal it; the strict CSP and output escaping reduce that risk. On a shared computer, always sign out.
* Map tiles are loaded from OpenStreetMap (`tile.openstreetmap.org`) when you open the Location page; OSM can see your IP address and the tile coordinates. Positions themselves are drawn in your browser and are not sent to OSM.
* PWA: the service worker never caches `/api/` responses. The only saved copies are the last Dashboard / Location answers kept in `localStorage` for offline viewing; they are deleted at sign-out and on session expiry. On a shared computer, sign out.
* Push notifications contain short text only (no coordinates). Subscriptions (an endpoint + keys) are stored per user and deleted with the account. `VAPID_PRIVATE_KEY` is a secret.
* A website phone keeps its device secret in this browser's `localStorage` (like the refresh token). XSS would expose it; the strict CSP and escaped output reduce that. "Disconnect" (or removing the phone on the Devices page) revokes it at once. The browser asks for geolocation permission itself, and only works on HTTPS.
* The radar uses your viewing device's location only inside the page to compute distance and direction; it is not uploaded.
* Bluetooth sightings are accepted only from the phone's owner, are range-checked, and expire from the database after 5 minutes.
* Live tracking is time-limited (30 s - 30 min), can only be started by the signed-in owner, is recorded in the activity log, and the phone shows its permanent notification while the service runs.

## Known weaknesses / not done
* No push channel, so remote commands need the phone's app online.
* BLE identity token can be replayed locally for ~15 minutes (see ble.md); no Bluetooth commands accepted for that reason.
* No email/phone verification, no password reset by email, no 2FA, no account lockout beyond rate limiting.
* In-process wake-ups: single server instance only.
* No automated dependency scanning; run `npm audit` periodically.
* Not reviewed by a security professional.

## If a secret is exposed
| What leaked | What to do |
|---|---|
| `JWT_SECRET` | Generate a new one, update it in `server/.env` / Render, restart. Everyone must sign in again. |
| MongoDB URI/password | Atlas -> Database Access -> edit user -> new password (or delete + recreate user); update `MONGODB_URI` everywhere; check Atlas access logs. |
| `.env` committed to GitHub | Treat as leaked (history keeps it): rotate **both** values above first, then remove the file from history (e.g. `git filter-repo`) or delete the repo and recreate it. |
| A device secret | Website -> Devices -> **Remove** that phone, then register it again in the app. |
| `VAPID_PRIVATE_KEY` | Run `npm run vapid`, replace both VAPID values, redeploy; everyone must press *Turn on notifications* again. |
| A user password | Settings -> Change password (signs out all sessions). |
| Android keystore / passwords | Create a new keystore; never commit it. |
