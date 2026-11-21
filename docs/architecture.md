# Architecture

```
ONLINE
 Browser / Android finder --HTTPS--> Express API (Render) --> MongoDB Atlas
                                         ^
 Lost phone (foreground service) --HTTPS long-poll (commands), heartbeat, location

NEARBY / OFFLINE (no server needed)
 Finder phone <== Bluetooth LE advertisements ==  Lost phone
```

## Components
* **web/** - 14 app pages + an offline page, installable as a PWA (manifest + service worker), plus small ES modules. `js/api.js` handles base-URL, tokens and refresh; `js/proximity.js` is pure logic shared in design with the Android app; pages never use `innerHTML` and have no inline scripts/styles (strict CSP).
* **server/** - `app.js` builds the Express app; `routes -> controllers -> services -> models`. `utils/` has pure, unit-tested logic (validation, command lifecycle, BLE token). `sockets/` pushes live updates to the website.
* **android/** - single module, code-built UI. `DeviceLinkService` (foreground) does heartbeat/poll/location/advertising; `FindActivity` does scanning; `Alerts` rings/vibrates/flashes.

## Data models (Mongoose)
`User` (settings embedded) - `Device` (secret hash, BLE key, battery, last location, flags) - `DeviceSession` (refresh sessions, TTL) - `Location` (90-day TTL) - `Command` (lifecycle, TTL) - `LostMode` - `ActivityLog` (180-day TTL). Indexes are declared in each model.

## Command lifecycle
```
requested (UI only) -> accepted -> queued -> delivered -> acknowledged -> executed
                                        \-> expired      \-> failed
```
| State | Evidence |
|---|---|
| requested | the browser/app just sent the request; nothing stored yet |
| accepted / queued | the server validated ownership + permission and **stored** the command |
| delivered | the server returned it in a poll response (the phone may not have processed it) |
| acknowledged | the phone itself called `/ack` |
| executed / failed | the phone itself called `/result` |
| expired | `expiresAt` passed (a 15 s sweeper + the checks on every transition) |

The UI only ever shows states present in `statusHistory`. A command still `queued` means **nothing happened on the phone**. Illegal jumps (e.g. `queued -> executed`) are rejected (409) - see `utils/commandLifecycle.js` and its tests.

## Why long-polling instead of "push"?
A normal HTTP or WebSocket connection cannot wake an Android app that is stopped or whose process was killed, and cannot reach an offline phone. This version keeps a **foreground service** alive that long-polls the server (one 25 s request at a time; a queued command releases it immediately). That works while the app is running with internet, and is easy to understand and test. **Reliable delivery to a suspended app needs Firebase Cloud Messaging (FCM)**: the server would send a high-priority data message, the app wakes and polls once. To complete it: create a Firebase project, add `google-services.json`, add the FCM dependency and a `FirebaseMessagingService`, store the FCM token in `Device`, and have `commandService.create` call the FCM HTTP v1 API using a service-account credential (kept in an environment variable). Until then remote ring is **partially implemented** and must not be described as fully reliable.

## Live location tracking
```
Website: [Track 5 min] -> POST /devices/:id/tracking  -> Device.tracking.until = now+5min, wake the phone's poll
Phone (service): poll answer contains tracking.active=true -> LocationTracker (GPS + network, every ~10 s)
              -> each good fix: POST /device-link/location  -> Location (history) + Device.lastLocation
Website: Socket.IO 'location:update' (instant) + 5 s refresh fallback -> map marker + trail
```
Honest labels: `tracking.active` = *requested*; `receivingLive` = a fix newer than 30 s really arrived; `LIVE` badge = phone online AND fix < 2 min old; everything else is `LAST KNOWN`. Fixes older than 2 minutes, worse than 2 km accuracy, or with a clock in the future are not sent by the phone (`LocationPolicy`). Tracking ends by itself at `until`; the phone stops within one poll (<= 25 s).

## Website phone (PWA as the lost phone) and the radar
`web/js/tracker.js` + `pages/thisphone.js` make the browser behave like the Android service: heartbeat, `watchPosition` -> `/device-link/location` (`source: browser`), long-poll commands. Same endpoints, same device credentials (`Authorization: Device id.secret`).
The radar (`web/js/geo.js` model, `radarView.js` drawing) plots **only** real inputs: the phone's recorded positions, this browser's own geolocation (if allowed; never sent to the server), and a Bluetooth sighting relayed by an Android finder (`/api/finder/:id/sightings`). Direction/distance need a fresh viewer fix and an error radius much smaller than the distance; otherwise the reason is displayed.

## Notifications (PWA)
`pushService` sends Web Push (VAPID) when a ring/vibrate reaches *executed / failed / expired*, and (opt-in) when a phone has been silent for `OFFLINE_NOTIFY_AFTER_SECONDS`. Payloads never contain locations. Subscriptions are per browser; dead ones are deleted when the push service answers 404/410.

## Online/offline rules
* A phone is "online" when its last contact (poll/heartbeat) was within `DEVICE_ONLINE_WINDOW_SECONDS` (60 s). The website shows exactly that, not a guess.
* Location is labelled **LIVE** only when the phone is online and the fix is under 2 minutes old; otherwise **LAST KNOWN**. If the phone never reported, the page says so - nothing is invented.
* When internet returns the service resumes polling (back-off 3 s -> 60 s), the next heartbeat updates battery/last seen, and the next location report updates the last known position. Commands that expired meanwhile stay expired.

## Scaling notes
Single instance: wake-ups (`deviceHub`) are in memory; Socket.IO rooms are in memory. To scale out use Redis (pub/sub + Socket.IO adapter). Not needed for personal use.

## Future directions
FCM push - authenticated GATT ring over Bluetooth - improved proximity (Kalman filter, calibration per phone model) - Bluetooth Direction Finding / UWB through the `Proximity*`/`BleScanner` abstraction - geofencing - family sharing - PWA - Play Store release.
