# MY FIND PHONE
**Smart online + offline personal phone finder** - a real, runnable development foundation.

| Part | Technology | Runs on |
|---|---|---|
| Website + installable PWA | HTML5, CSS3, vanilla JavaScript (no framework, no build step) | Served by the API server, or any static host (HTTPS needed for install/notifications) |
| API server | Node.js, Express, Socket.IO, Mongoose, Web Push | Your Windows PC (development) / Render (production) |
| Database | MongoDB Atlas | Atlas free cluster |
| Android app | Kotlin, native Android SDK, BLE, LocationManager | Your Android phones |

> **Honest status:** a foundation, not a finished or audited product. Several things are **written but unverified on real phones**. Read [What works, what was tested](#what-works-what-was-tested-and-what-needs-your-phone) first.

**New here? Open [docs/START_HERE.md](docs/START_HERE.md)** (and [docs/FEATURE_STATUS.md](docs/FEATURE_STATUS.md) for what is WORKING / NEEDS PHYSICAL DEVICE TESTING / NOT SUPPORTED) - every step in order, from installing Node.js to finding your phone from another device.

## What it does
* **GPS, online:** the Android app reports the phone's position (every 15 min; every minute in Lost Mode). **Live tracking** (website -> Location -> *Track*) makes it report every ~10 s for up to 30 min; the map shows marker, accuracy circle and trail. The badge says **LIVE** only when a fresh fix really arrived, otherwise **LAST KNOWN**.
* **Remote ring:** Ring / Stop / Vibrate with an evidence-based status list: *accepted -> queued -> delivered -> acknowledged -> executed* (or *failed / expired*). Only **executed** means the phone itself reported the alarm started.
* **Nearby, offline (Bluetooth LE):** the lost phone advertises a rotating HMAC identity token; a second Android phone scans, accepts only that token, smooths RSSI and shows an **approximate** proximity ring (VERY FAR ... FOUND) with faster beeps. Works with no internet once the finder phone has saved the keys.
* **Website phone:** the installed PWA on a phone can itself be the phone you find (**This phone** page): it registers as a device, shares its real browser position and answers Ring/Vibrate - while its page is open and awake (documented limits).
* **Radar:** a live radar of the phone's *real* recorded positions; distance and direction only when your own location is known and the GPS errors are small enough; Bluetooth shown only when an Android finder phone relays it.
* **PWA:** installable, opens offline (saved info marked as saved), push notifications for ring results and "phone went offline". See [docs/pwa.md](docs/pwa.md).
* **Lost Mode**, activity log, sessions, password change, delete account.
* BLE RSSI is **not** exact distance or direction; this is not AirTag precision.

## Folder structure
```
my-find-phone/
├── web/                      Website + PWA (15 pages), plain HTML/CSS/JS
│   ├── *.html, manifest.webmanifest, sw.js, offline.html, config.js, write-config.js, _headers
│   ├── css/styles.css
│   ├── assets/ (logo.svg, icons/)
│   └── js/ (api, shell, pwa, map, proximity, beep, finderView, realtime, ui, offlineCache, pages/*)
├── server/                   API (Express + MongoDB)
│   ├── server.js, package.json, .env.example
│   ├── src/ (app.js, config/, controllers/, middleware/, models/, routes/, services/, sockets/, utils/)
│   ├── tests/ (unit/, integration/, helpers/)
│   └── scripts/              check-syntax, check-wiring, run-tests, generate-vapid, live-check
├── android/MyFindPhone/      Android Studio project (Kotlin, 32 files)
├── docs/                     START_HERE, setup, deployment, pwa, ble, api, architecture, security, testing
├── scripts/                  check-web.js, check-pwa.js
├── render.yaml               optional Render blueprint
└── README.md
```

## Where each part runs
* **Your laptop (only while developing):** `npm start` on port 4000 (API + website), Android Studio.
* **Render (production):** the same server + your Atlas database. The laptop can be off.
* **Android phones:** the app. The lost phone runs a foreground service (visible notification); the finder phone scans Bluetooth.
* **Browsers (laptop/phone):** the website/PWA = the remote control.

## Environment variables (`server/.env`)
| Variable | Required | Meaning |
|---|---|---|
| `MONGODB_URI` | yes | Atlas connection string (with database name) |
| `JWT_SECRET` | production | 32+ random characters |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | for notifications | create with `npm run vapid`; subject `mailto:you@example.com` |
| `PORT` | no | 4000 locally; Render sets it |
| `NODE_ENV` | no | `production` on Render |
| `CLIENT_URLS` | if website hosted separately | Comma-separated allowed website origins (CORS) |
| `SERVE_WEB` | no | `true` = API also serves `../web` (default) |
| `COMMAND_TTL_SECONDS`, `ACCESS_TOKEN_TTL_MIN`, `REFRESH_TOKEN_TTL_DAYS`, `DEVICE_ONLINE_WINDOW_SECONDS`, `OFFLINE_NOTIFY_AFTER_SECONDS`, `LOG_LEVEL` | no | Tuning, defaults in `.env.example` |

Website: `web/config.js` -> `API_BASE_URL` (empty = same origin; static hosts regenerate it with `node write-config.js`). Android: server address on the sign-in screen, or `API_BASE_URL` in `android/MyFindPhone/gradle.properties`.

## Commands
| Task | Command |
|---|---|
| Install | `cd server && npm install` |
| Start | `npm start` (auto-restart: `npm run dev`) |
| Unit tests (no database) | `cd server && npm test` |
| Static checks: syntax, wiring, website, PWA | `npm run check` (repo root) |
| Integration tests (need `TEST_MONGODB_URI`) | `cd server && npm run test:integration` |
| Notification keys | `cd server && npm run vapid` |
| **Test the real, running API** (local or Render) | `cd server && node scripts/live-check.js https://YOUR-SERVICE.onrender.com` |

## What works, what was tested, and what needs your phone
Full PASS / NOT RUN table: **[docs/testing.md](docs/testing.md)**.

| Feature | State |
|---|---|
| Server logic (validation, command state machine, tracking rules, push policy, BLE token, config) | **Unit-tested, passing** |
| Server wiring (every import/route handler resolves) | **Checked, passing** |
| Every website page script (run against the real server response shapes), API client, service worker, radar model, website-phone tracker and alarm, map maths, proximity/beep logic | **Tested in a sandbox, passing** (found and fixed 2 real bugs) |
| PWA files (manifest, icons, precache list) | **Statically checked, passing** |
| Real MongoDB behaviour, auth, ownership, full command flow (written as integration tests) | **NOT RUN** (no database in the build environment) |
| PWA install and notifications on a phone | **Needs your phone** (HTTPS) |
| Android app compile | **NOT RUN** - expect to fix some first-build errors |
| GPS accuracy, live tracking, background behaviour | **Needs your phone** |
| BLE advertise/scan/RSSI, ring, vibration, flashlight | **Needs two phones** |
| Remote ring to a suspended/killed app | **Not implemented** (needs Firebase push); works while the app's findable service runs |
| Ring over Bluetooth, direction finding, UWB | Not implemented |
| Play Store readiness | Not ready |

## Troubleshooting (most common)
* `Cannot connect to MongoDB` -> check `MONGODB_URI`, Atlas user/password and *Network Access*.
* "Install app" missing -> use HTTPS (the Render address), Chrome, reload once.
* Notifications "not configured" -> run `npm run vapid`, set the three VAPID variables, restart.
* Phone cannot reach the laptop server -> use the laptop's LAN IP, same Wi-Fi, allow Node.js through Windows Firewall, debug build.
* First request on Render slow -> free instances sleep (about a minute).
* More: [docs/setup.md](docs/setup.md#troubleshooting).

## Security notes
bcrypt passwords, short-lived access tokens, rotating refresh tokens with reuse detection, ownership checks on every device route, rate limiting, Helmet/CSP, CORS allow-list, validation, no secrets in the repo. **Not independently audited.** See [docs/security.md](docs/security.md).

## Roadmap
Firebase Cloud Messaging for reliable remote ring - authenticated BLE (GATT) ring - better proximity algorithms - Bluetooth Direction Finding / UWB - geofencing - smartwatch/earbuds - family sharing - Play Store release.

## License
Personal learning project. No license granted for redistribution.
