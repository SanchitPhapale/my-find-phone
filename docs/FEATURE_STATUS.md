# Feature status - what is really verified

Three labels only:

| Label | Meaning |
|---|---|
| **WORKING** | Verified by an automated test that was **actually executed** in the build sandbox (logic, or a page script run against the real server response shapes). It does **not** mean it has been seen working on a phone. |
| **NEEDS PHYSICAL DEVICE TESTING** | Written, but it depends on a real phone, a real browser, or your real server + MongoDB, none of which the build sandbox had. Not verified. |
| **NOT SUPPORTED** | Cannot be done with the available technology, or deliberately not implemented. The app says so instead of pretending. |

Where something is partly verified, both facts are listed. Re-check the second column yourself with [START_HERE.md](START_HERE.md) and `npm run live-check`.

## 1. Connecting (pairing) a phone
| Feature | Status | Detail |
|---|---|---|
| PWA phone: "This phone" page registers the browser as a device (`platform: pwa`), saves its secret only in that browser, needs the signed-in owner | **WORKING** (page test) | request body, auth header and saved credentials checked |
| ...same, end to end against the real server + MongoDB | **NEEDS PHYSICAL DEVICE TESTING** | run `npm run live-check` and the START_HERE steps |
| Server refuses Bluetooth for a website phone, wrong secret -> 401, other account -> 404 | **NEEDS PHYSICAL DEVICE TESTING** | covered by `live-check` and integration tests (not run here) |
| Android app registration | **NEEDS PHYSICAL DEVICE TESTING** | Kotlin never compiled here |
| Disconnect / revoke a phone | **NEEDS PHYSICAL DEVICE TESTING** | |

## 2. Real GPS location and status
| Feature | Status | Detail |
|---|---|---|
| PWA phone sends real browser position (`source: browser`, real timestamp + accuracy), skips stale / inaccurate / too-frequent fixes | **WORKING** (unit + page test, using a stand-in for the browser's geolocation) | |
| ...a real position from a real phone, and the permission prompt | **NEEDS PHYSICAL DEVICE TESTING** | needs HTTPS and a phone |
| Android sends GPS/network fixes (precise/approximate/background permission handling) | **NEEDS PHYSICAL DEVICE TESTING** | Kotlin not compiled |
| Android fix filter (`LocationPolicy`) | **NEEDS PHYSICAL DEVICE TESTING** | Kotlin unit test written, not run. The identical JS version is **WORKING** |
| Online/offline, last-seen and battery come only from what the phone sent (offline before first contact, battery shown only if reported) | **NEEDS PHYSICAL DEVICE TESTING** | rule checked by `live-check` against your server; DTO shape **WORKING** |
| LIVE vs LAST KNOWN labelling; "receiving live" only with a fresh fix | **WORKING** (rules unit-tested) | server end-to-end: needs testing |
| Live tracking request -> phone told on next poll -> positions every ~10 s -> stops itself | **NEEDS PHYSICAL DEVICE TESTING** | rules **WORKING** |
| PWA phone reporting while the screen is off / app in background | **NOT SUPPORTED** | browsers pause pages; see limits below |
| Android reporting in the background | **NEEDS PHYSICAL DEVICE TESTING** | foreground service; "Allow all the time" recommended; some brands kill apps |
| Battery for a website phone | **NEEDS PHYSICAL DEVICE TESTING** | only if Chrome provides the Battery API; otherwise shown as "not reported" |

## 3. Finding it from another device (laptop / any phone, nothing installed)
| Feature | Status | Detail |
|---|---|---|
| Website pages Dashboard, Devices, Find, **Radar**, Location, Lost Mode, History, This phone, Settings, Security, Help run without errors against real server data shapes | **WORKING** | 14 page scripts executed |
| Second device needs no app: everything is on the website | **WORKING** (by design; no app code path is required) | |
| How the pages look / layout on a phone and laptop | **NEEDS PHYSICAL DEVICE TESTING** | open each page in Chrome |
| Map with trail and accuracy circle (OpenStreetMap tiles) | **NEEDS PHYSICAL DEVICE TESTING** | maths **WORKING** |

## 4. Radar
| Feature | Status | Detail |
|---|---|---|
| Radar model: dots = the phone's real recorded positions, marker = latest report; nothing random; same input = same output | **WORKING** | unit-tested against independent Python reference values |
| Distance + direction shown **only** when your own location is known/recent and the GPS errors are small enough; otherwise the reason is shown instead of numbers; "last known" labelled | **WORKING** | |
| Radar drawing (rings, sweep, glow, smooth movement) | **NEEDS PHYSICAL DEVICE TESTING** | needs a browser |
| Your own device's position for direction (browser geolocation, stays in the page) | **NEEDS PHYSICAL DEVICE TESTING** | |
| Bluetooth detection on the radar (relayed by an Android finder phone) | **NEEDS PHYSICAL DEVICE TESTING** | freshness/validation rules **WORKING** |
| A website scanning Bluetooth by itself | **NOT SUPPORTED** | browsers cannot do this reliably |
| Exact distance or direction from Bluetooth signal strength | **NOT SUPPORTED** | RSSI is only approximate proximity |
| Saying the phone is "found" | **NOT SUPPORTED** | the radar never claims it; it shows reports and error ranges |

## 5. Remote ring
| Feature | Status | Detail |
|---|---|---|
| Command lifecycle: accepted -> queued -> delivered -> acknowledged -> executed / failed / expired; no skipping, no repeats | **WORKING** (rules) | end to end: needs testing |
| Website phone: acknowledges first, reports **executed only if the sound really started**, otherwise **failed** with the reason | **WORKING** (unit + page test; a false "executed" makes two tests fail) | |
| ...actual alarm audible, vibration, volume, Do Not Disturb | **NEEDS PHYSICAL DEVICE TESTING** | needs "Enable ringing" tap each page load |
| Android ring (alarm stream, vibration, flashlight) | **NEEDS PHYSICAL DEVICE TESTING** | |
| Website shows "executed" only after the phone confirmed | **NEEDS PHYSICAL DEVICE TESTING** | rule **WORKING**; server `live-check` verifies it |
| Ringing a phone whose app/page is closed or killed | **NOT SUPPORTED** | needs Firebase push for Android; a website phone can only get an alert notification (below) |
| Alert notification to a website phone when you press Ring (does not ring it; asks the person to open the page) | **NEEDS PHYSICAL DEVICE TESTING** | message/policy **WORKING** |
| Ring over Bluetooth with no internet | **NOT SUPPORTED** | not implemented |
| Vibrate on iPhone/Safari | **NOT SUPPORTED** | Safari has no Vibration API (reported as failed) |

## 6. Bluetooth (offline nearby finding, Android app)
| Feature | Status | Detail |
|---|---|---|
| Identity token (HMAC) shared by server and app; accept adjacent time windows only | **WORKING** (JS vectors + Python); Kotlin copy **NEEDS PHYSICAL DEVICE TESTING** | |
| RSSI smoothing / states / beep cadence | **WORKING** (JS unit); Kotlin copy **NEEDS PHYSICAL DEVICE TESTING** | |
| Advertising, scanning, permissions, foreground service | **NEEDS PHYSICAL DEVICE TESTING** | needs two Android phones |
| Works with no internet once keys are saved | **NEEDS PHYSICAL DEVICE TESTING** | |
| Direction finding (AoA) / UWB | **NOT SUPPORTED** | |

## 7. Notifications, PWA, security, deployment
| Feature | Status | Detail |
|---|---|---|
| Service worker (precache, offline fallback, never touches `/api`, push + click handling) | **WORKING** (run in a sandbox with fake cache/network) | |
| Manifest, icons (192/512/maskable), precache list | **WORKING** (static checks) | |
| Installing on Android, offline start on a phone, real push delivery | **NEEDS PHYSICAL DEVICE TESTING** | HTTPS required |
| Authentication, token refresh, redirect rules in the website client | **WORKING** | against a fake server |
| Password hashing, ownership checks, rate limits, CORS, CSP on the real server | **NEEDS PHYSICAL DEVICE TESTING** | integration tests + `live-check` |
| Deployment to Render, Atlas network access | **NEEDS PHYSICAL DEVICE TESTING** | |
| Background operation of a PWA | **NOT SUPPORTED** | |
| Play Store readiness | **NOT SUPPORTED** | |

## Why this much is "needs testing"
The build environment had no internet, no MongoDB, no browser and no phones, so the real server, real GPS, real sound and real Bluetooth could not be exercised. Everything that could be tested without them was, and each important rule was mutation-tested (the tests were shown to fail when the rule is broken).
