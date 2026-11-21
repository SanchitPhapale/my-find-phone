# The website as an installable app (PWA)

The website is a **Progressive Web App**: it has a manifest, a service worker, icons, an offline page, an "Install app" button and push notifications. It still uses only plain HTML, CSS and JavaScript.

## What is included
| File | Purpose |
|---|---|
| `web/manifest.webmanifest` | App name, icons (192, 512, maskable), colours, start page, shortcuts (Find, Location) |
| `web/sw.js` | Service worker: saves the app shell so it opens offline, shows `offline.html` when a page cannot load, shows push notifications, opens the right page when you tap one. **Never caches `/api/` responses.** |
| `web/offline.html` | Friendly fallback page |
| `web/assets/icons/*` | App icons, Apple touch icon, notification badge |
| `web/js/pwa.js` | Registers the service worker, install prompt, notification subscribe/unsubscribe |
| `web/js/offlineCache.js` | Saves the last Dashboard / Location answers so "last known" information can be shown offline (marked as saved; wiped at sign-out) |
| `web/_headers` | Netlify / Cloudflare Pages headers for `sw.js` |
| Server: `/api/push/*`, `pushService.js`, `npm run vapid` | Sends notifications (Web Push with VAPID keys) |

## Requirements (why "Install app" sometimes does not appear)
* The page must be opened over **HTTPS** (your `https://xxx.onrender.com`). `http://localhost` also works on the laptop. `http://192.168.x.x` does **not** (browsers disable service workers and push on insecure addresses).
* Chrome / Edge on Android (or desktop Chrome/Edge). Firefox on Android can use it but handles installing differently.
* The manifest must be valid and the service worker registered: reload the page once after the first visit.
* `node scripts/check-pwa.js` checks the manifest, icon sizes, the precache list and the service-worker handlers (no browser needed).

## Install on your Android phone
1. Open `https://YOUR-SERVICE.onrender.com` in **Chrome**.
2. Sign in. Menu **⋮ -> Install app** (some versions: *Add to Home screen -> Install*). Or tap **Install app** in the top bar.
3. Open it from the home screen / app drawer. It opens full-screen.
4. **Settings -> Turn on notifications on this device** (allow the permission) -> **Send test**.
5. Updating: when you deploy new files, bump `VERSION` in `web/sw.js` (e.g. `mfp-v3`) and add any new files to its `SHELL` list. Phones update the next time the app is opened online.
Install on a laptop: Chrome address-bar install icon, or ⋮ -> *Cast, save and share -> Install page as app*.
iPhone/iPad: Safari -> Share -> *Add to Home Screen*; notifications need iOS 16.4+ and the installed app. **Not tested.**

## Notifications (Web Push)
1. Run `npm run vapid` in `server/` and put `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` in `.env` and in Render's Environment tab. The private key is a **secret**.
2. Restart the server (log shows `push.enabled`). Without keys the website says notifications are not configured.
3. In the app: Settings -> turn on -> **Send test**. Choose what you want to hear about:
   * *a Ring/Vibrate finished, failed, or was not received* (on by default),
   * *a phone stopped contacting the server for 3+ minutes* (off by default).
4. How it is verified: **Send test** sends a real push. The server can only tell that the push service **accepted** it. Only you can confirm it appeared on the screen.

## Offline behaviour
| Situation | What you get |
|---|---|
| No internet, app opened | The shell opens. Dashboard/Location show the **saved copy** with a yellow "Offline - saved ..." note; online/offline status is shown as unknown. |
| No internet, tap Ring/Track/Lost Mode | A clear error. Nothing is queued locally (a delayed ring would be misleading). |
| Page never opened before, offline | `offline.html` |
| Notifications while the app is closed | Yes, delivered by the browser's push service (Chrome/Google's service on Android) |

## Background limits (honest)
* The PWA runs **only while its window is open**. It cannot keep a connection, scan Bluetooth, or send location in the background. The **Android app** does those.
* The PWA is the **controller** (laptop, spare phone, your phone when it is not the lost one). It cannot ring or locate *the phone it is installed on* once that phone is lost, because it cannot run in the background.
* Notifications can arrive late or not at all when the phone is in battery-saver / Doze, when Chrome is restricted, when Do Not Disturb hides them, or when notification permission is off.
* Push needs the server awake enough to send it: a sleeping free Render server cannot send "phone went offline" notifications.
* Web Bluetooth cannot reliably scan for nearby phones (it is experimental/behind flags), so Bluetooth finding is **not** offered in the PWA.

## What still needs a real phone
Installing, offline start, notifications (test + real events), update after a new deploy, behaviour with battery saver. See [testing.md](testing.md).

## Using the installed app AS the phone you want to find ("This phone")
Menu **This phone** (needs you signed in): **Connect this phone** registers the browser as a device (`platform: pwa`). **Start sharing** then
* watches the real geolocation (permission prompt, HTTPS only) and sends a position to the server: every ~10 s while you track from another device, otherwise about once a minute;
* sends a heartbeat each minute (battery **only if** Chrome provides it, location permission, "no Bluetooth");
* long-polls for commands. A **Ring** is acknowledged first and reported **executed only if the sound really started** (otherwise *failed* with the reason, e.g. sound blocked); **Vibrate** is executed only if the browser can vibrate.
Limits (not fixable in a website): it works only while the page is open and the phone awake (the Screen Wake Lock option helps); sound needs one tap on **Enable ringing** after each page load; sound cannot override silent mode or Do Not Disturb; no Bluetooth; Chrome may pause the page in the background. With **Notifications for this phone** enabled, pressing Ring on another device also sends a push **alert** (vibration + "tap to open"); that alert is not a ring and never makes the command "executed".
