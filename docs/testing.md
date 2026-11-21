# Test report and test plan

Build environment: Linux sandbox, Node 22, **no internet, no MongoDB, no browser, no Android SDK, no phones**. Anything needing those is **NOT RUN** and is listed in [FEATURE_STATUS.md](FEATURE_STATUS.md) as *NEEDS PHYSICAL DEVICE TESTING*. Nothing is marked PASSED unless it was really executed here.

## A. Executed in this delivery
| # | Check | Result |
|---|---|---|
| 1 | `cd server && npm test` - **111 unit tests in 16 files** | **PASSED 111/111** |
| 2 | `npm run check` (repo root): syntax + declared dependencies, **wiring check** (59 server modules load, 77 route registrations have real handlers, `createApp()` builds), website check (15 pages: links, assets, imports, no inline scripts/styles, no `innerHTML`, no secrets), **PWA check** (manifest, icon sizes, 53 precached files all exist and cover every page/CSS/JS file, service-worker handlers) | **PASSED** |
| 3 | `web/write-config.js`, package.json/XML/manifest well-formedness, secret scan, ZIP re-extracted and re-tested | **PASSED** |
| 4 | Kotlin bracket balance (32 files) | **PASSED (weak - not a compile)** |

### What the 111 unit tests cover (per file)
| File | Tests | Covers |
|---|---|---|
| `validate`, `sanitize`, `env`, `crypto-hub` | 10, 2, 6, 3 | field rules, injection stripping, config incl. VAPID, wake-up hub |
| `commandLifecycle` | 6 | legal/illegal command transitions, honest meanings |
| `bleToken` | 5 | HMAC identity token vectors (also computed with Python), time windows |
| `proximity` | 7 | RSSI states, outlier rejection, trend, signal lost, beep cadence |
| `tracking-push` | 7 | live-tracking rules, "receiving live" needs a fresh fix, push policy, VAPID keys |
| `sighting-alert` | 3 | Bluetooth relay is fresh-only (server clock); no NO_SIGNAL sightings; the website-phone alert never claims a ring |
| `geo` | 9 | haversine/bearing vs Python reference, **radar model uses only real data**, direction only when trustworthy, deterministic, out-of-range dots excluded, BLE passthrough |
| `tracker` | 10 | what a website phone sends and when; **executed only if the sound really started**; ack-first; duplicates/expired ignored; no battery unless provided |
| `alarm` | 3 | alarm refuses before "Enable ringing"; really starts/stops; honest failure |
| `sw` | 10 | service worker run in a sandbox: precache, never touches `/api`, offline fallbacks, push, click |
| `web-api` | 8 | website API client: API address priority, login, token refresh/single-flight, redirect, network errors |
| `map` | 1 | tile maths vs independent Python values |
| `pages-smoke` | 21 | every page script (14) run in its own process against a fake DOM and **fake API payloads built with the REAL server DTOs**; "This phone" register/share flow (heartbeat, position `source: browser`, Device auth header, ring reported FAILED when no sound possible); Radar loads position/history/Bluetooth sighting; Ring click sends an idempotent authenticated request |

**Mutation checks (the tests were shown to FAIL when the rule is broken):** a website phone that always reports "executed" fails two tests; re-introducing the earlier `find.js` use-before-declare bug fails its page test; renaming a controller export or a require path fails the wiring check.
**Bugs found by testing and fixed:** `find.js` crashed on load (variable used before declaration); service worker unhandled rejection when serving a cached file offline.
*(The "fake geolocation" and "fake DOM" in the page tests are scaffolding for the page logic. They prove the page code and data shapes, not that a real phone's GPS works.)*

## B. Written, NOT RUN
| What | How to run it |
|---|---|
| `server/tests/integration/api.test.js` - **20 tests** against real Express + MongoDB (auth, refresh reuse, ownership, command lifecycle, expiry, location, live tracking, website phone registration, Bluetooth relay, push, PWA headers, CORS) | `$env:TEST_MONGODB_URI="<uri>"; npm run test:integration` |
| **`server/scripts/live-check.js`** - walks the real HTTP API of a running server (local or Render): register, pair a website phone, heartbeat, position, tracking, full ring lifecycle (queued -> delivered -> acknowledged -> executed, no skipping), Bluetooth relay, ownership 404s, then deletes its throw-away data | `node scripts/live-check.js http://localhost:4000` or your Render URL |

## C. NOT RUN - needs the real thing (see FEATURE_STATUS.md)
`npm install`, starting the server against MongoDB; browser rendering/animation of the Radar and map; PWA install, offline start and real push delivery on Android; real GPS from the website phone and the Android app; live tracking in the real world; the real alarm sound/vibration/flashlight; Android compile + the Kotlin unit tests (`BleIdentityTest`, `ProximityEstimatorTest`, `LocationPolicyTest`); Bluetooth advertise/scan/relay between two phones; Render deployment.

## D. Manual two-phone test sheet (fill in PASS / FAIL)
| # | Test | Expected | Result |
|---|---|---|---|
| 1 | Website phone: Connect, Start sharing, allow location | Laptop Dashboard: Online, last seen < 1 min; "Position" has accuracy | |
| 2 | Same, screen locked for 2 min | (Likely stops - documented) note what happens | |
| 3 | Radar -> Track live while walking outside | Marker moves ~10 s; LIVE badge; trail grows | |
| 4 | Radar -> Use my location (laptop) | Distance/direction only if error is small; else the reason is shown | |
| 5 | Ring a website phone with "Enable ringing" tapped | Sound; list ends at **Executed** | |
| 6 | Ring a website phone without "Enable ringing" | **Failed: sound is blocked** (never Executed) | |
| 7 | Ring with page closed | Stays Queued -> Expired; a notification asks to open the page | |
| 8 | Android app: register, findable, Diagnostics all green | green rows | |
| 9 | Ring the Android phone, also on silent | Alarm; Executed | |
| 10 | Android app killed, then Ring | Queued -> Expired (not supported) | |
| 11 | Two Android phones: scan, walk to the phone | RSSI rises, states advance, beeps speed up | |
| 12 | Finder online: Radar -> Bluetooth panel | Shows detection ~every 3 s; disappears ~15 s after stopping | |
| 13 | Finder offline (Wi-Fi/data off) | Scanning/beeps still work | |
| 14 | Lost Mode on | Message appears on the Android phone / website phone | |
| 15 | Notifications: Settings -> Send test; ring result | Notification appears | |
