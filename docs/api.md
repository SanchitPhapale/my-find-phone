# REST API

Base URL: `http://localhost:4000` (local) or your Render URL. All bodies are JSON. Errors always look like:
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Some fields are invalid", "details": { "password": "must be at least 10 characters" } } }
```
Auth for people: `Authorization: Bearer <accessToken>`. Auth for phones: `Authorization: Device <deviceId>.<deviceSecret>`.

`GET /health` -> `200 {"status":"ok","service":"my-find-phone-api","version","database":"connected","uptimeSeconds","time"}`; `503 {"status":"degraded","database":"disconnected"}` if MongoDB is down.

## /api/auth
| Method + path | Body | Result |
|---|---|---|
| POST `/register` | `name, username, password` + `email` and/or `phone` | 201 `{user, accessToken, expiresInSeconds, refreshToken}`; 409 `ACCOUNT_EXISTS` |
| POST `/login` | `identifier` (username/email/phone), `password` | 200 same shape; 401 `BAD_CREDENTIALS` |
| POST `/refresh` | `refreshToken` | 200 new pair; 401 `INVALID_REFRESH` / `REFRESH_REUSED` / `SESSION_EXPIRED` |
| POST `/logout` (auth) | `refreshToken` | 204 |
| GET `/sessions` (auth) | - | `{sessions:[{id, client, createdAt, current}]}` |
| DELETE `/sessions/:id` (auth) | - | 204 / 404 |

## /api/users (auth)
`GET /me` - `PATCH /me {name}` - `POST /me/password {currentPassword,newPassword}` (204, signs out everywhere) - `DELETE /me {password}` (204, deletes all data).

## /api/devices (auth, owner only)
| | |
|---|---|
| POST `/register` | `platform?` (`android` default, or `pwa` for the website phone), `installId, name, model?, osVersion?, appVersion?, bleSupported?, bleAdvertiseSupported?` -> 201 (or 200 on re-pair) `{device, credentials:{deviceId, deviceSecret}, ble:{key, companyId, version, windowSeconds}}` - **secret shown once** |
| GET `/` | `{devices:[...with lostMode]}` |
| GET `/:id` - PATCH `/:id {name}` - DELETE `/:id` (revoke, 204) | |
| POST `/:id/ring` `{durationSeconds?}`, `/:id/stop-ring`, `/:id/vibrate` | 202 `{command, deduplicated, deviceOnline, note}`; optional header `Idempotency-Key` |
| GET `/:id/commands` - GET `/:id/commands/:commandId` | `{command:{id,type,status,meaning,history[],expiresAt,failureReason}}` |
| POST `/:id/tracking` `{durationSeconds?: 30-1800, default 300}` - DELETE `/:id/tracking` | start/stop **live tracking**: the phone is told (through its next poll) to send a position every ~10 s until the time is up. Response `tracking:{active, until, receivingLive}`; `receivingLive` is true only while a fresh fix (< 30 s) really arrived |
| GET `/:id/location` - GET `/:id/history` - POST `/:id/lost-mode` | aliases of the routes below |

Command `status`: `accepted, queued, delivered, acknowledged, executed, failed, expired` - see [architecture.md](architecture.md#command-lifecycle). A `202` only means the server stored the command.

## /api/location (auth)
`GET /:deviceId` -> `{location, kind:"LIVE"|"LAST_KNOWN"|"NONE", deviceOnline, locationPermission}` (LIVE only when the phone is online and the fix is < 2 min old) - `GET /:deviceId/history?limit=50`.

## /api/push (notifications)
`GET /public-key` (no sign-in) `{enabled, publicKey}` - `GET /status` `{enabled, subscriptions}` - `POST /subscribe` (browser `PushSubscription` JSON, optional `deviceId` of YOUR website phone so it can receive "ring requested" alerts) - `POST /unsubscribe {endpoint}` - `POST /test` (sends a real test notification; `sent` = accepted by the push service).

## /api/finder (auth)
Bluetooth relay: `POST /:deviceId/sightings {rssi (-100..-20), state (VERY_FAR..FOUND), finderName?}` (sent by an Android finder phone while scanning; owner of the phone only) - `GET /:deviceId/sighting` -> `{sighting: {rssi, state, ageSeconds, ...} | null}`; `null` unless a sighting arrived in the last 15 s by the **server** clock. A browser cannot create real sightings: they come only from a scanning phone.
`GET /profiles` / `GET /:deviceId/profile` -> `{profiles:[{deviceId,name,advertiseSupported,bleKey,companyId,version,windowSeconds}]}` (`Cache-Control: no-store`).

## /api/lost-mode (auth)
`GET /` active ones - `GET /:deviceId` - `POST /:deviceId {confirm:true, message?, contactPhone?}` (400 without `confirm:true`) - `DELETE /:deviceId`.

## /api/history (auth)
`GET /?deviceId=&limit=&before=<ISO date>` -> `{events:[...], nextBefore}`.

## /api/settings (auth)
`GET /` - `PUT /` `{beep?, vibrate?, volume?(0-1), locationHistory?, notifyCommands?, notifyOffline?}`.

## /api/device-link (phone credentials)
| | |
|---|---|
| POST `/heartbeat` | `{batteryLevel?, charging?, bleSupported?, bleAdvertiseSupported?, bleAdvertising?, locationPermission? (granted/approximate/denied/unknown), backgroundLocation?, appVersion?, osVersion?}` -> `{ok, serverTime, lostMode, tracking}` |
| GET `/commands/poll?wait=25` | long-poll (0-25 s) -> `{commands:[{commandId,type,params,createdAt,expiresAt}], lostMode, tracking:{active,until,intervalSeconds}, serverTime}`; marks `queued -> delivered` |
| POST `/commands/:commandId/ack` | `delivered -> acknowledged` (409 `COMMAND_EXPIRED` / `ILLEGAL_TRANSITION`) |
| POST `/commands/:commandId/result` | `{status:"executed"|"failed", reason?}` |
| POST `/location` | `{lat,lng,accuracyM?,recordedAt,source? (gps/network/fused/browser/unknown)}` |

## Real-time (Socket.IO, website only)
Connect to the server origin with `auth: { token: <accessToken> }`. Events to the owner only: `command:update`, `device:heartbeat`, `device:status` (online, lost, tracking), `location:update` (live positions).

Rate limits: auth routes 20 / 15 min per IP; ring/stop/vibrate/lost-mode 30 / min; everything else 600 / 15 min; phones 1500 / 15 min. Exceeding returns `429 RATE_LIMITED`.
